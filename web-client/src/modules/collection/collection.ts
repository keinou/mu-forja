import { makeObservable, observable, runInAction } from 'mobx';
import { Social } from '../social/social';
import { Hero } from '../hero/state';
import type { Item } from '@/ecs/world';
import catalogRaw from './catalog.json';

export type CollectionEntry = {
  id: number;
  g: number;
  n: number;
  name: string;
  cat: string;
  maxTier: number;
  kind: 'armadura' | 'arma' | 'escudo' | 'asa' | 'pet' | 'joia';
  w: number;
};

export type CollectionSet = {
  id: number;
  name: string;
  type: 'normal' | 'ancient';
  def: number;
  hp: number;
  pieces: number[];
};

export type CollectionCatalog = {
  entries: CollectionEntry[];
  sets: CollectionSet[];
};

export const COLLECTION_CATALOG: CollectionCatalog = catalogRaw as CollectionCatalog;

export const COLLECTION_CATEGORIES: { id: string; labelPt: string; labelEn: string }[] = [
  { id: 'espadas', labelPt: 'Espadas', labelEn: 'Swords' },
  { id: 'luvasrf', labelPt: 'Luvas RF', labelEn: 'RF Gloves' },
  { id: 'machados', labelPt: 'Machados', labelEn: 'Axes' },
  { id: 'macas', labelPt: 'Maças', labelEn: 'Maces' },
  { id: 'lancas', labelPt: 'Lanças', labelEn: 'Spears' },
  { id: 'arcos', labelPt: 'Arcos', labelEn: 'Bows' },
  { id: 'cajados', labelPt: 'Cajados', labelEn: 'Staffs' },
  { id: 'escudos', labelPt: 'Escudos', labelEn: 'Shields' },
  { id: 'elmos', labelPt: 'Elmos', labelEn: 'Helms' },
  { id: 'peitos', labelPt: 'Armaduras', labelEn: 'Armor' },
  { id: 'calcas', labelPt: 'Calças', labelEn: 'Pants' },
  { id: 'luvas', labelPt: 'Luvas', labelEn: 'Gloves' },
  { id: 'botas', labelPt: 'Botas', labelEn: 'Boots' },
  { id: 'asa1', labelPt: 'Asas N1', labelEn: 'Wings T1' },
  { id: 'asa2', labelPt: 'Asas N2', labelEn: 'Wings T2' },
  { id: 'asa3', labelPt: 'Asas N3', labelEn: 'Wings T3' },
  { id: 'pets', labelPt: 'Pets', labelEn: 'Pets' },
  { id: 'joias', labelPt: 'Joias', labelEn: 'Jewelry' },
];

export const CAP_DEF = 150;
export const CAP_HP = 300;
export const CAP_DMG = 80;

export const TIER_MULT = [1.0, 1.5, 2.0, 2.5, 3.0];

export function tierLabel(tier: number): string {
  switch (tier) {
    case 0: return 'Base';
    case 1: return '+9';
    case 2: return '+13';
    case 3: return 'Exc';
    case 4: return 'Anc';
    default: return '—';
  }
}

export function classifyItemTier(item: Item, maxTier: number): number {
  let raw = 0;
  if (item.isAncient) raw = 4;
  else if (item.isExcellent) raw = 3;
  else if ((item.lvl ?? 0) >= 13) raw = 2;
  else if ((item.lvl ?? 0) >= 9) raw = 1;
  return Math.min(raw, maxTier);
}

export type InventoryMatch = {
  fingerprint?: number;
  warn?: boolean;
  warnText?: string;
  slot: number;
  tier: number;
  level: number;
  isExcellent: boolean;
  isAncient: boolean;
  hasLuck?: boolean;
  hasSkill?: boolean;
};

class CollectionStore {
  open = false;
  synced = false;
  busy = false;

  registeredCount = 0;
  totalEntries = COLLECTION_CATALOG.entries.length;
  normalSetsDone = 0;
  ancientSetsDone = 0;
  catsCompleted = 0;

  bonusDef = 0;
  bonusHp = 0;
  bonusDmg = 0;

  tiers = new Map<number, number>();

  statusText = '';
  statusError = false;

  constructor() {
    makeObservable(this, {
      open: observable,
      synced: observable,
      busy: observable,
      registeredCount: observable,
      totalEntries: observable,
      normalSetsDone: observable,
      ancientSetsDone: observable,
      catsCompleted: observable,
      bonusDef: observable,
      bonusHp: observable,
      bonusDmg: observable,
      tiers: observable,
      statusText: observable,
      statusError: observable,
    });
  }

  getTier(entryId: number): number {
    return this.tiers.get(entryId) ?? -1;
  }

  setOpen(v: boolean): void {
    runInAction(() => {
      this.open = v;
      if (v) {
        this.statusText = '';
        this.statusError = false;
      }
    });
    if (v && !this.synced) {
      this.requestSync();
    }
  }

  toggle(): void {
    this.setOpen(!this.open);
  }

  requestSync(): void {
    try {
      Social.sendChat('/colecao sync');
    } catch {
      // offline / preview
    }
  }

  registerSlot(slot: number, fingerprint?: number): void {
    if (this.busy) return;
    runInAction(() => {
      this.busy = true;
      this.statusText = '';
      this.statusError = false;
    });
    try {
      Social.sendChat('/colecao reg ' + slot + (fingerprint === undefined ? '' : ' ' + fingerprint));
    } catch {
      runInAction(() => {
        this.busy = false;
      });
    }
  }


  listBagCandidates(): { slot: number; entry: CollectionEntry; match: InventoryMatch }[] {
    const items = Hero.items;
    const out: { slot: number; entry: CollectionEntry; match: InventoryMatch }[] = [];
    if (!items) return out;
    for (let slot = 12; slot < items.length; slot++) {
      const it = items[slot];
      if (!it) continue;
      const entry = COLLECTION_CATALOG.entries.find(e => e.g === it.group && e.n === it.num);
      if (!entry) continue;
      const tier = classifyItemTier(it, entry.maxTier);
      if (tier <= this.getTier(entry.id)) continue;
      const lv = it.lvl ?? 0;
      const exc = Boolean(it.isExcellent);
      const anc = Boolean(it.isAncient);
      const luck = Boolean(it.luck);
      const skill = Boolean(it.hasSkill);
      const type = it.group * 512 + it.num;
      const fingerprint = (type & 0xffff) | ((lv & 15) << 16) | ((exc ? 1 : 0) << 20) | ((anc ? 1 : 0) << 21) | ((luck ? 1 : 0) << 22) | ((skill ? 1 : 0) << 23);
      const raw = anc ? 4 : exc ? 3 : lv >= 13 ? 2 : lv >= 9 ? 1 : 0;
      const reasons: string[] = [];
      if (raw > tier) reasons.push('O item vale mais que o tier que será registrado.');
      if (luck || skill) reasons.push('O item tem Luck ou Skill.');
      const needed = tier <= 0 ? 0 : tier === 1 ? 9 : 13;
      if (!exc && !anc && lv > needed) reasons.push('O nível é maior do que o necessário.');
      const disc = it.ancientDiscriminator ?? 0;
      let wornSet = false;
      if (disc > 0) {
        for (let eq = 0; eq < 12 && eq < items.length; eq++) {
          const worn = items[eq];
          if (worn && (worn.ancientDiscriminator ?? 0) === disc) { wornSet = true; break; }
        }
      }
      if (wornSet) reasons.push('Este item faz parte de um set que você está usando.');
      else if (anc) reasons.push('O item pertence a um set Ancient.');
      out.push({
        slot,
        entry,
        match: {
          slot,
          tier,
          level: lv,
          isExcellent: exc,
          isAncient: anc,
          hasLuck: luck,
          hasSkill: skill,
          fingerprint,
          warn: reasons.length > 0,
          warnText: reasons.join(' ') + (reasons.length ? ' Confirme de novo somente se quiser consumir este item.' : ''),
        },
      });
    }
    return out;
  }
  findBestInventoryMatch(entry: CollectionEntry): InventoryMatch | null {
    const items = Hero.items;
    if (!items || items.length <= 12) return null;
    const currentTier = this.getTier(entry.id);
    let best: InventoryMatch | null = null;
    for (let slot = 12; slot < items.length; slot++) {
      const it = items[slot];
      if (!it) continue;
      if (it.group !== entry.g || it.num !== entry.n) continue;
      const tier = classifyItemTier(it, entry.maxTier);
      if (tier <= currentTier) continue;
      if (!best || tier > best.tier) {
        best = {
          slot,
          tier,
          level: it.lvl ?? 0,
          isExcellent: Boolean(it.isExcellent),
          isAncient: Boolean(it.isAncient),
        };
      }
    }
    return best;
  }

  handleServerMessage(text: string): boolean {
    if (!text.startsWith('@@CL|')) return false;
    const parts = text.split('|');
    const kind = parts[1];
    runInAction(() => {
      if (kind === 'OPEN') {
        this.open = true;
      } else if (kind === 'ST' && parts.length >= 10) {
        this.registeredCount = parseInt(parts[2], 10) || 0;
        this.totalEntries = parseInt(parts[3], 10) || COLLECTION_CATALOG.entries.length;
        this.normalSetsDone = parseInt(parts[4], 10) || 0;
        this.ancientSetsDone = parseInt(parts[5], 10) || 0;
        this.catsCompleted = parseInt(parts[6], 10) || 0;
        this.bonusDef = parseInt(parts[7], 10) || 0;
        this.bonusHp = parseInt(parts[8], 10) || 0;
        this.bonusDmg = parseInt(parts[9], 10) || 0;
        this.synced = true;
        this.busy = false;
      } else if (kind === 'CH' && parts.length >= 4) {
        const chunkIdx = parseInt(parts[2], 10) || 0;
        const payload = parts[3] || '';
        const base = chunkIdx * 153;
        for (let i = 0; i < payload.length; i++) {
          const idx = base + i;
          if (idx >= COLLECTION_CATALOG.entries.length) break;
          const entry = COLLECTION_CATALOG.entries[idx];
          const ch = payload.charCodeAt(i);
          if (ch >= 49 && ch <= 53) {
            this.tiers.set(entry.id, ch - 49);
          } else {
            this.tiers.delete(entry.id);
          }
        }
        this.synced = true;
      } else if (kind === 'OK' && parts.length >= 8) {
        const entryId = parseInt(parts[3], 10) || 0;
        const tier = parseInt(parts[4], 10) || 0;
        if (entryId > 0) this.tiers.set(entryId, tier);
        this.bonusDef = parseInt(parts[5], 10) || this.bonusDef;
        this.bonusHp = parseInt(parts[6], 10) || this.bonusHp;
        this.bonusDmg = parseInt(parts[7], 10) || this.bonusDmg;
        this.statusText = 'Item registrado no tier ' + tierLabel(tier) + '!';
        this.statusError = false;
        this.busy = false;
      } else if (kind === 'ERR') {
        const msg = parts.slice(3).join('|') || parts[2] || 'Erro ao registrar item.';
        this.statusText = msg;
        this.statusError = true;
        this.busy = false;
      }
    });
    return true;
  }

  loadPreviewState(): void {
    runInAction(() => {
      this.tiers.clear();
      const sample = COLLECTION_CATALOG.entries.slice(0, 38);
      sample.forEach((e, idx) => {
        const t = Math.min(e.maxTier, idx % 5);
        this.tiers.set(e.id, t);
      });
      this.registeredCount = sample.length;
      this.totalEntries = COLLECTION_CATALOG.entries.length;
      this.normalSetsDone = 4;
      this.ancientSetsDone = 2;
      this.catsCompleted = 1;
      this.bonusDef = 34;
      this.bonusHp = 58;
      this.bonusDmg = 19;
      this.synced = true;
      this.busy = false;
      this.statusText = 'Coleção sincronizada · pré-visualização ativa.';
      this.statusError = false;
      this.open = true;
    });
  }
}

export const Collection = new CollectionStore();

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__forjaCollection = Collection;
}
