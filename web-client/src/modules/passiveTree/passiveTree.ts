import { makeAutoObservable, runInAction } from 'mobx';
import catalogRaw from './catalog.json';

async function sendTreeChat(cmd: string): Promise<void> {
  try {
    const { Social } = await import('@/modules/social/social');
    Social.sendChat(cmd);
  } catch {
    // Not connected
  }
}

export interface PassiveEffect {
  stat: string;
  value: number;
  agg: string;
  pvpFactor: number;
}

export interface PassiveNode {
  id: number;
  code: string;
  kind: 'start' | 'small' | 'notable' | 'keystone' | 'socket';
  name: string;
  region: string;
  classStart: string | null;
  x: number;
  y: number;
  desc: string;
  enabled: boolean;
  effects: PassiveEffect[];
}

export interface PassiveCatalog {
  version: number;
  maxPoints: number;
  nodes: PassiveNode[];
  edges: [number, number][];
}

export const PASSIVE_CATALOG = catalogRaw as unknown as PassiveCatalog;

export const NODE_BY_ID = new Map<number, PassiveNode>(
  PASSIVE_CATALOG.nodes.map(n => [n.id, n]),
);

export const ADJACENCY = new Map<number, number[]>();
for (const n of PASSIVE_CATALOG.nodes) ADJACENCY.set(n.id, []);
for (const [a, b] of PASSIVE_CATALOG.edges) {
  ADJACENCY.get(a)?.push(b);
  ADJACENCY.get(b)?.push(a);
}

export const REGION_META: Record<string, { label: string; color: string }> = {
  Início: { label: 'Início', color: '#f5a623' },
  Guerra: { label: 'Guerra', color: '#d85a44' },
  Bastião: { label: 'Bastião', color: '#c89b3c' },
  Arcano: { label: 'Arcano', color: '#7fa8e8' },
  Precisão: { label: 'Precisão', color: '#e6b85c' },
  Caos: { label: 'Caos', color: '#c07be0' },
  Fortuna: { label: 'Fortuna', color: '#f0c850' },
  Keystone: { label: 'Pedras-Chave', color: '#e06448' },
  Joia: { label: 'Engastes', color: '#b5c0cc' },
};

export function nodeCost(node: PassiveNode): number {
  return node.kind === 'start' ? 0 : 1;
}

export function regionColor(region: string): string {
  return REGION_META[region]?.color ?? '#8c7040';
}

function decodeMaskHex(hex: string): Set<number> {
  const out = new Set<number>();
  const clean = hex.trim();
  for (let i = 0; i < clean.length; i++) {
    const nibble = parseInt(clean[i], 16);
    if (Number.isNaN(nibble)) continue;
    for (let bit = 0; bit < 4; bit++) {
      if ((nibble & (1 << bit)) !== 0) {
        const id = i * 4 + bit + 1;
        if (NODE_BY_ID.has(id)) out.add(id);
      }
    }
  }
  return out;
}

class PassiveTreeStore {
  open = false;
  synced = false;
  earned = 0;
  spent = 0;
  fromResets = 0;
  fromMaster = 0;
  fromBestiary = 0;
  startNodeId = 1;
  freeRespec = false;
  respecNodeCost = 500_000;
  respecAllCost = 2_000_000;
  respecCountToday = 0;
  maxRespecsPerDay = 3;
  allocated = new Set<number>([1]);
  statusText = '';
  statusError = false;
  busy = false;

  constructor() {
    makeAutoObservable(this);
  }

  get available(): number {
    return Math.max(0, this.earned - this.spent);
  }

  setOpen(v: boolean): void {
    this.open = v;
    if (v) this.requestSync();
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  requestSync(): void {
    void sendTreeChat('/arvore info');
  }

  allocate(nodeId: number): void {
    if (!this.canAllocate(nodeId)) return;
    this.busy = true;
    this.statusText = 'Alocando nó...';
    this.statusError = false;
    void sendTreeChat(`/arvore alocar ${nodeId}`);
  }

  deallocate(nodeId: number): void {
    if (!this.canDeallocate(nodeId)) return;
    this.busy = true;
    this.statusText = 'Removendo nó...';
    this.statusError = false;
    void sendTreeChat(`/arvore remover ${nodeId}`);
  }

  respecAll(): void {
    if (this.spent <= 0) return;
    this.busy = true;
    this.statusText = 'Executando respec total...';
    this.statusError = false;
    void sendTreeChat('/arvore respec');
  }

  isAllocated(nodeId: number): boolean {
    return this.allocated.has(nodeId);
  }

  isReachable(nodeId: number): boolean {
    if (this.allocated.has(nodeId)) return false;
    for (const nb of ADJACENCY.get(nodeId) ?? []) {
      if (this.allocated.has(nb)) return true;
    }
    return false;
  }

  canAllocate(nodeId: number): boolean {
    const node = NODE_BY_ID.get(nodeId);
    if (!node || !node.enabled || node.kind === 'start') return false;
    if (this.allocated.has(nodeId)) return false;
    if (this.available < nodeCost(node)) return false;
    return this.isReachable(nodeId);
  }

  canDeallocate(nodeId: number): boolean {
    const node = NODE_BY_ID.get(nodeId);
    if (!node || node.kind === 'start') return false;
    if (!this.allocated.has(nodeId)) return false;
    const remaining = new Set(this.allocated);
    remaining.delete(nodeId);
    if (!remaining.has(this.startNodeId)) return false;
    const visited = new Set<number>([this.startNodeId]);
    const queue = [this.startNodeId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nb of ADJACENCY.get(cur) ?? []) {
        if (remaining.has(nb) && !visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    return visited.size === remaining.size;
  }

  handleServerMessage(text: string): boolean {
    if (!text.startsWith('@@PT|')) return false;
    const parts = text.split('|');
    const kind = parts[1];
    runInAction(() => {
      if (kind === 'ST' && parts.length >= 10) {
        const classCode = parts[2];
        const startNode = PASSIVE_CATALOG.nodes.find(n => n.kind === 'start' && n.classStart === classCode);
        this.startNodeId = startNode?.id ?? 1;
        this.earned = parseInt(parts[3], 10) || 0;
        this.spent = parseInt(parts[4], 10) || 0;
        const resets = parseInt(parts[5], 10) || 0;
        const ml = parseInt(parts[6], 10) || 0;
        const pets = parseInt(parts[7], 10) || 0;
        this.fromResets = Math.min(100, resets);
        this.fromMaster = Math.min(20, Math.floor(ml / 10));
        this.fromBestiary = Math.min(7, Math.floor(pets / 50));
        this.freeRespec = parts[8] === '1';
        const mult = Math.max(1, resets);
        this.respecNodeCost = 500_000 * mult;
        this.respecAllCost = 2_000_000 * mult;
        const mask = decodeMaskHex(parts[9]);
        mask.add(this.startNodeId);
        this.allocated = mask;
        this.synced = true;
        this.busy = false;
      } else if (kind === 'OK') {
        const act = parts[2] || '';
        this.statusText =
          act === 'alocar' ? 'Nó alocado com sucesso.'
          : act === 'remover' ? 'Nó removido com sucesso.'
          : act === 'respec' ? 'Respec completo concluído!'
          : 'Operação concluída.';
        this.statusError = false;
        this.busy = false;
      } else if (kind === 'ERR') {
        const code = parts[2] || 'ERRO';
        const errMap: Record<string, string> = {
          NAO_LIGADO: 'Só é possível alocar um nó ligado a outro já alocado.',
          SEM_PONTOS: 'Sem pontos disponíveis.',
          DESCONECTA: 'Não é possível remover: desconectaria outros nós.',
          FORA_DA_ZONA_SEGURA: 'Respec só é permitido em safezone (fora de eventos/dungeon).',
          SEM_CUSTO: 'Zen ou Jewel of Creation insuficientes.',
          LIMITE_DIARIO: 'Limite diário de 3 respecs completos atingido.',
          COOLDOWN: 'Aguarde alguns segundos antes de outro respec.',
          JA_ALOCADO: 'Este nó já está alocado.',
          NO_INICIAL: 'O início da classe não pode ser removido.',
        };
        this.statusText = errMap[code] || ('Ação recusada: ' + code);
        this.statusError = true;
        this.busy = false;
      }
    });
    return true;
  }

  loadPreviewState(opts?: {
    earned?: number;
    fromResets?: number;
    fromMaster?: number;
    fromBestiary?: number;
    startNodeId?: number;
    allocatedIds?: number[];
  }): void {
    runInAction(() => {
      this.earned = opts?.earned ?? 48;
      this.fromResets = opts?.fromResets ?? 34;
      this.fromMaster = opts?.fromMaster ?? 10;
      this.fromBestiary = opts?.fromBestiary ?? 4;
      this.startNodeId = opts?.startNodeId ?? 1;
      const alloc = new Set<number>(opts?.allocatedIds ?? [1]);
      alloc.add(this.startNodeId);
      this.allocated = alloc;
      let sp = 0;
      for (const id of alloc) {
        const n = NODE_BY_ID.get(id);
        if (n) sp += nodeCost(n);
      }
      this.spent = sp;
      this.freeRespec = true;
      this.synced = true;
      this.statusText = 'Árvore sincronizada · 308 nós · 14 Pedras-Chave ativas.';
      this.statusError = false;
      this.open = true;
    });
  }
}

export const PassiveTree = new PassiveTreeStore();

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__forjaPassiveTree = PassiveTree;
}
