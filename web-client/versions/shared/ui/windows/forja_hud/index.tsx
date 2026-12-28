import './style.less';
import { observer } from 'mobx-react-lite';
import { observable, runInAction } from 'mobx';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { useEventBus } from '@/controllers/interface/hooks';
import { AppState, UIState } from '@/controllers/interface/uiState';
import { Hero } from '@/modules/hero/state';
import { Social } from '@/modules/social/social';
import { requestMiniPetRefresh } from '@/controllers/actors/miniPetFollower';

type Panel = 'bestiary' | 'pass' | 'vip' | 'market' | 'dungeon';

const ForjaUi = observable({
  open: null as Panel | null,
});

function setPanel(panel: Panel | null) {
  runInAction(() => {
    ForjaUi.open = panel;
  });
}

function togglePanel(panel: Panel) {
  setPanel(ForjaUi.open === panel ? null : panel);
}

function apiBase() {
  return `http://${window.location.hostname}:3001`;
}

type BestiaryEntry = {
  monster_number: number;
  monster_name: string;
  monster_level: number;
  tier: string;
  kills_required: number;
  bonus_label: string;
  kills: number;
  unlocked: boolean;
  equipped: boolean;
};

type BestiaryData = {
  character: string | null;
  unlocked?: number;
  catalogSize?: number;
  equipped?: { monster_number: number; monster_name: string; tier: string } | null;
  bonuses?: { max_hp: number; phys_dmg: number; wiz_dmg: number; defense: number; money: number };
  entries?: BestiaryEntry[];
  missing?: boolean;
};

type PassData = {
  title?: string;
  xpPerLevel: number;
  maxLevel: number;
  progress: null | {
    character: string;
    xp: number;
    level: number;
    is_premium: boolean;
    claimed_free_level: number;
    claimed_premium_level: number;
    daily_kills: number;
    weekly_kills: number;
    golden_kills: number;
    resets_done: number;
    event_completions: number;
  };
  missions: { id: string; label: string; goal: number | null; field: string }[];
  rewards: { level: number; track: string; reward_label: string; zen_amount: number }[];
};

type VipData = {
  character: string;
  tier: number;
  tierName: string;
  expiresAt: string | null;
  active: boolean;
  perks: string[];
  extraVaults?: number;
  totalVaults?: number;
  chaosBonusPercent?: number;
  comparison: { tier: number; name: string; expBonusPercent: number; resetDiscountPercent: number; extraVaults?: number; totalVaults?: number; chaosBonusPercent?: number; perks: string[] }[];
};

const tierLabel: Record<string, string> = { normal: 'Normal', golden: 'Dourado', boss: 'Chefe' };

function stopGameInput(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const onPointerDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    const target = ev.target as HTMLElement;
    if (target.closest('button')) return;
    drag.current = { dx: ev.clientX - pos.x, dy: ev.clientY - pos.y };
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  };

  const onPointerMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    ev.stopPropagation();
    setPos({ x: ev.clientX - drag.current.dx, y: ev.clientY - drag.current.dy });
  };

  const onPointerUp = () => {
    drag.current = null;
  };

  const onWheel = (ev: ReactWheelEvent) => {
    ev.stopPropagation();
  };

  return (
    <div
      className="forja-modal"
      role="dialog"
      aria-label={title}
      data-forja-window={title}
      style={{
        left: '50%',
        top: '12%',
        transform: `translate(calc(-50% + ${pos.x}px), ${pos.y}px)`,
      }}
      onPointerDown={stopGameInput}
      onMouseDown={stopGameInput}
      onWheel={onWheel}
      onWheelCapture={onWheel}
    >
      <div
        className="forja-modal-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <h2>{title}</h2>
        <button className="forja-close" type="button" aria-label="Fechar" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="forja-modal-body">{children}</div>
    </div>
  );
}

function BestiaryPanel({ character }: { character: string }) {
  const [data, setData] = useState<BestiaryData | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'progress' | 'special'>('all');
  const [busy, setBusy] = useState<number | 'off' | null>(null);

  const load = async () => {
    try {
      const res = await fetch(`${apiBase()}/api/bestiary?character=${encodeURIComponent(character)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('falha');
      setData((await res.json()) as BestiaryData);
      setError('');
    } catch {
      setError('Não foi possível carregar o bestiário.');
    }
  };

  useEffect(() => {
    void load();
  }, [character]);

  const equip = async (monsterNumber: number | null) => {
    setBusy(monsterNumber ?? 'off');
    try {
      const res = await fetch(`${apiBase()}/api/pets/equip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ character, monsterNumber }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof body.message === 'string' ? body.message : 'Não foi possível equipar o pet.');
      } else {
        setError('');
        requestMiniPetRefresh();
        await load();
      }
    } catch {
      setError('Não foi possível equipar o pet.');
    } finally {
      setBusy(null);
    }
  };

  const entries = (data?.entries ?? []).filter(entry => {
    const q = query.trim().toLowerCase();
    if (q && !entry.monster_name.toLowerCase().includes(q) && String(entry.monster_number) !== q) return false;
    if (filter === 'unlocked') return entry.unlocked;
    if (filter === 'progress') return !entry.unlocked && entry.kills > 0;
    if (filter === 'special') return entry.tier === 'golden' || entry.tier === 'boss';
    return true;
  });

  const bonuses = data?.bonuses;
  const equipped = data?.equipped && typeof data.equipped === 'object' ? data.equipped : null;

  return (
    <div data-forja-panel="bestiary">
      {error ? <p className="forja-error">{error}</p> : null}
      <div className="forja-summary">
        <div className="forja-card">
          <strong>Pets desbloqueados</strong>
          <span>{data ? `${data.unlocked ?? 0} / ${data.catalogSize ?? 0}` : '…'}</span>
        </div>
        <div className="forja-card">
          <strong>Pet equipado</strong>
          <span>{equipped ? `${equipped.monster_name} (#${equipped.monster_number})` : 'Nenhum'}</span>
        </div>
        <div className="forja-card">
          <strong>Bônus permanentes</strong>
          <span>
            +{bonuses?.max_hp ?? 0} HP · +{bonuses?.phys_dmg ?? 0} físico · +{bonuses?.wiz_dmg ?? 0} mágico · +{bonuses?.defense ?? 0} defesa · +{(((bonuses?.money ?? 0) * 100)).toFixed(1)}% zen
          </span>
        </div>
      </div>
      <div className="forja-toolbar">
        <input
          value={query}
          placeholder="Buscar monstro"
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => e.stopPropagation()}
        />
        {([
          ['all', 'Todos'],
          ['unlocked', 'Desbloqueados'],
          ['progress', 'Em progresso'],
          ['special', 'Dourados/Bosses'],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" className={`forja-tab ${filter === id ? 'active' : ''}`} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="forja-grid">
        {entries.map(entry => {
          const pct = entry.unlocked ? 100 : Math.min(100, Math.round((entry.kills / Math.max(entry.kills_required, 1)) * 100));
          return (
            <article className="forja-mob" key={entry.monster_number} data-monster={entry.monster_number}>
              <h3>{entry.monster_name}</h3>
              <div className="forja-meta">
                #{entry.monster_number} · Nv {entry.monster_level} · {tierLabel[entry.tier] ?? entry.tier}
              </div>
              <div className="forja-bar"><span style={{ width: `${pct}%` }} /></div>
              <div className="forja-meta">
                {entry.unlocked ? 'Desbloqueado' : `${entry.kills} / ${entry.kills_required}`} · {entry.bonus_label}
              </div>
              {entry.unlocked ? (
                <button
                  type="button"
                  className="forja-equip"
                  disabled={busy !== null}
                  onClick={() => void equip(entry.equipped ? null : entry.monster_number)}
                >
                  {entry.equipped ? 'Desequipar' : 'Equipar'}
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function PassPanel({ character }: { character: string }) {
  const [data, setData] = useState<PassData | null>(null);
  const [error, setError] = useState('');
  const [claimNote, setClaimNote] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${apiBase()}/api/battlepass?character=${encodeURIComponent(character)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('falha');
        const json = (await res.json()) as PassData;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) setError('Não foi possível carregar o Passe da Forja.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [character]);

  const progress = data?.progress;
  const level = progress?.level ?? 1;
  const xp = progress?.xp ?? 0;
  const xpPer = data?.xpPerLevel ?? 400;
  const into = xpPer > 0 ? xp % xpPer : 0;
  const pct = Math.min(100, Math.round((into / Math.max(xpPer, 1)) * 100));
  const free = data?.rewards.filter(r => r.track === 'free') ?? [];
  const premium = data?.rewards.filter(r => r.track === 'premium') ?? [];

  const claim = () => {
    const ok = Social.sendChat('/pass claim');
    setClaimNote(ok ? 'Pedido /pass claim enviado ao servidor.' : 'Não foi possível enviar agora. Digite /pass claim no chat.');
  };

  return (
    <div data-forja-panel="pass">
      {error ? <p className="forja-error">{error}</p> : null}
      <div className="forja-summary">
        <div className="forja-card">
          <strong>Temporada 1</strong>
          <span>Nível {level} / {data?.maxLevel ?? 30}</span>
        </div>
        <div className="forja-card">
          <strong>XP</strong>
          <span>{xp} XP</span>
          <div className="forja-bar"><span style={{ width: `${pct}%` }} /></div>
        </div>
        <div className="forja-card">
          <strong>Trilha</strong>
          <span>{progress?.is_premium ? 'Premium' : 'Gratuita'}</span>
        </div>
      </div>
      <div className="forja-grid">
        {(data?.missions ?? []).map(mission => {
          const value = progress ? Number((progress as Record<string, unknown>)[mission.field] ?? 0) : 0;
          const goal = mission.goal;
          const missionPct = goal ? Math.min(100, Math.round((value / goal) * 100)) : 0;
          return (
            <div className="forja-card" key={mission.id}>
              <strong>{mission.label}</strong>
              <span>{goal ? `${value} / ${goal}` : String(value)}</span>
              {goal ? <div className="forja-bar"><span style={{ width: `${missionPct}%` }} /></div> : null}
            </div>
          );
        })}
      </div>
      <div className="forja-toolbar" style={{ marginTop: 12 }}>
        <button type="button" className="forja-equip" onClick={claim}>Resgatar (/pass claim)</button>
        <span className="forja-note">{claimNote || 'Você também pode digitar /pass claim no chat.'}</span>
      </div>
      <div className="forja-ladder">
        <div>
          <h3>Trilha Gratuita</h3>
          <table>
            <thead><tr><th>Nv</th><th>Recompensa</th></tr></thead>
            <tbody>
              {free.map(r => (
                <tr key={r.level}>
                  <td>{r.level}{progress && progress.claimed_free_level >= r.level ? ' ✓' : ''}</td>
                  <td>{r.reward_label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h3>Trilha Premium · Cosmética/QoL</h3>
          <table>
            <thead><tr><th>Nv</th><th>Recompensa</th></tr></thead>
            <tbody>
              {premium.map(r => (
                <tr key={r.level}>
                  <td>{r.level}{progress && progress.claimed_premium_level >= r.level ? ' ✓' : ''}</td>
                  <td>{r.reward_label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function VipPanel({ character }: { character: string }) {
  const [data, setData] = useState<VipData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${apiBase()}/api/vip?character=${encodeURIComponent(character)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('falha');
        const json = (await res.json()) as VipData;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) setError('Não foi possível carregar o VIP.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [character]);

  const expiry = data?.expiresAt ? new Date(data.expiresAt).toLocaleString('pt-BR') : 'sem expiração';

  return (
    <div data-forja-panel="vip">
      {error ? <p className="forja-error">{error}</p> : null}
      <div className="forja-summary">
        <div className="forja-card">
          <strong>Tier atual</strong>
          <span>{data?.tierName ?? '…'}</span>
        </div>
        <div className="forja-card">
          <strong>Validade</strong>
          <span>{data ? (data.active ? expiry : 'sem VIP ativo') : '…'}</span>
        </div>
        <div className="forja-card">
          <strong>Benefícios ativos</strong>
          <span>{data?.perks?.join(' · ') ?? '…'}</span>
        </div>
      </div>
      <p><span className="forja-badge">Plano único · Zero Pay-to-Win</span> Sem dano ou defesa extra em PvP.</p>
      <div className="forja-grid">
        {(data?.comparison ?? []).map(tier => (
          <div className="forja-card" key={tier.tier}>
            <strong>{tier.name}{data?.tier === tier.tier ? ' · seu plano' : ''}</strong>
            <div>{tier.expBonusPercent ? `+${tier.expBonusPercent}% EXP e Master EXP` : 'EXP padrão'}</div>
            <div>{tier.resetDiscountPercent ? `-${tier.resetDiscountPercent}% Zen no /reset` : 'Custo padrão no /reset'}</div>
            <div>{tier.extraVaults ? `+${tier.extraVaults} baús extras (${tier.totalVaults ?? 3} baús clicáveis)` : '1 baú da conta (Baú 1)'}</div>
            <div>{tier.chaosBonusPercent ? `+${tier.chaosBonusPercent}% de sucesso na Chaos Machine` : 'Taxa padrão na Chaos Machine'}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

type MarketListing = {
  id: number;
  seller: string;
  itemName: string;
  itemLevel: number;
  hasSkill: boolean;
  hasLuck: boolean;
  optionLevel: number;
  excellentCount: number;
  isAncient: boolean;
  socketCount: number;
  optionsSummary: string;
  currency: string;
  price: number;
  own: boolean;
};

type MarketData = {
  listings: MarketListing[];
  character: string | null;
  jewelBank?: { bless: number; soul: number; chaos: number; life: number; creation: number; zen: number };
  pendingDeliveries?: number;
  ownListings?: MarketListing[];
};

const marketCurrency: Record<string, string> = { zen: 'Zen', bless: 'Bless', soul: 'Soul', chaos: 'Chaos', life: 'Life', creation: 'Creation' };

function MarketPanel({ character }: { character: string }) {
  const [data, setData] = useState<MarketData | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  const [currency, setCurrency] = useState('');
  const [excellent, setExcellent] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  const load = async () => {
    const params = new URLSearchParams();
    params.set('character', character);
    if (query.trim()) params.set('q', query.trim());
    if (currency) params.set('currency', currency);
    if (excellent) params.set('excellent', '1');
    try {
      const res = await fetch(`${apiBase()}/api/market?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('falha');
      setData((await res.json()) as MarketData);
      setError('');
    } catch {
      setError('Não foi possível carregar o mercado.');
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => void load(), 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character, query, currency, excellent]);

  const act = async (kind: 'buy' | 'cancel', id: number) => {
    setBusy(id);
    try {
      const res = await fetch(`${apiBase()}/api/market/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ character, listingId: id }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      setNote(typeof body.message === 'string' ? body.message : res.ok ? 'Operação concluída.' : 'Não foi possível concluir.');
      await load();
    } catch {
      setNote('Não foi possível concluir a operação agora.');
    } finally {
      setBusy(null);
    }
  };

  const claim = () => {
    const ok = Social.sendChat('/market claim');
    setNote(ok ? 'Pedido /market claim enviado ao servidor.' : 'Não foi possível enviar agora.');
    setTimeout(() => void load(), 1200);
  };

  const jbankCmd = (action: 'deposit' | 'withdraw', cur: string, qty: string | number) => {
    const cmd = `/jbank ${action} ${cur} ${qty}`;
    const ok = Social.sendChat(cmd);
    setNote(ok ? `Enviado: ${action === 'deposit' ? 'Depositar' : 'Sacar'} ${qty === 'all' ? 'tudo' : qty} ${marketCurrency[cur] ?? cur}.` : 'Aguarde um instante antes do próximo clique.');
    setTimeout(() => void load(), 750);
  };

  const bank = data?.jewelBank;
  const listings = data?.listings ?? [];

  return (
    <div data-forja-panel="market">
      {error ? <p className="forja-error">{error}</p> : null}
      <div className="forja-summary forja-market-bank">
        <div className="forja-card">
          <strong>Entregas pendentes</strong>
          <span>{data?.pendingDeliveries ?? 0}</span>
        </div>
        <div className="forja-card">
          <strong>Meus anúncios</strong>
          <span>{data?.ownListings?.length ?? 0}</span>
        </div>
      </div>
      <div className="forja-jbank-panel">
        <div className="forja-jbank-title">Banco de Joias (clique para depositar ou sacar direto da mochila)</div>
        <div className="forja-jbank-grid">
          {(['bless', 'soul', 'chaos', 'life', 'creation'] as const).map(cur => (
            <div className="forja-jbank-row" key={cur}>
              <span className="forja-jbank-name">{marketCurrency[cur]} <b>{bank ? bank[cur] : '…'}</b></span>
              <span className="forja-jbank-btns">
                <button type="button" className="forja-jb-btn dep" onClick={() => jbankCmd('deposit', cur, 1)}>+1</button>
                <button type="button" className="forja-jb-btn dep" onClick={() => jbankCmd('deposit', cur, 10)}>+10</button>
                <button type="button" className="forja-jb-btn dep" onClick={() => jbankCmd('deposit', cur, 'all')}>Tudo</button>
                <button type="button" className="forja-jb-btn wdr" onClick={() => jbankCmd('withdraw', cur, 1)}>-1</button>
                <button type="button" className="forja-jb-btn wdr" onClick={() => jbankCmd('withdraw', cur, 10)}>-10</button>
              </span>
            </div>
          ))}
          <div className="forja-jbank-row">
            <span className="forja-jbank-name">Zen <b>{bank ? bank.zen.toLocaleString('pt-BR') : '…'}</b></span>
            <span className="forja-jbank-btns">
              <button type="button" className="forja-jb-btn dep" onClick={() => jbankCmd('deposit', 'zen', 1000000)}>+1M</button>
              <button type="button" className="forja-jb-btn wdr" onClick={() => jbankCmd('withdraw', 'zen', 1000000)}>-1M</button>
            </span>
          </div>
        </div>
      </div>
      <div className="forja-toolbar">
        <input value={query} placeholder="Buscar item, opção ou vendedor" onChange={e => setQuery(e.target.value)} onKeyDown={e => e.stopPropagation()} />
        <select className="forja-select" value={currency} onChange={e => setCurrency(e.target.value)} onKeyDown={e => e.stopPropagation()}>
          <option value="">Todas as moedas</option>
          {Object.entries(marketCurrency).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button type="button" className={`forja-tab ${excellent ? 'active' : ''}`} onClick={() => setExcellent(v => !v)}>
          Só Excelentes
        </button>
        <button type="button" className="forja-tab" onClick={() => void load()}>Atualizar</button>
        <button type="button" className="forja-equip" onClick={claim}>Receber entregas (/market claim)</button>
      </div>
      {note ? <p className="forja-note">{note}</p> : null}
      <div className="forja-grid">
        {data && listings.length === 0 ? <p className="forja-note">Nenhum anúncio ativo com esses filtros.</p> : null}
        {listings.map(l => (
          <article className={`forja-mob forja-market-item${l.excellentCount > 0 ? ' exc' : ''}${l.isAncient ? ' anc' : ''}`} key={l.id} data-listing={l.id}>
            <h3>{l.excellentCount > 0 ? 'Excellent ' : ''}{l.isAncient ? 'Ancient ' : ''}{l.itemName}{l.itemLevel > 0 ? ` +${l.itemLevel}` : ''} <small>#{l.id}</small></h3>
            <div className="forja-market-badges">
              {l.excellentCount > 0 ? <span className="forja-badge">Excellent x{l.excellentCount}</span> : null}
              {l.isAncient ? <span className="forja-badge">Ancient</span> : null}
              {l.hasSkill ? <span className="forja-badge">Skill</span> : null}
              {l.hasLuck ? <span className="forja-badge">Luck</span> : null}
              {l.optionLevel > 0 ? <span className="forja-badge">Opção +{l.optionLevel * 4}</span> : null}
              {l.socketCount > 0 ? <span className="forja-badge">Sockets {l.socketCount}</span> : null}
            </div>
            <div className="forja-meta">{l.optionsSummary}</div>
            <div className="forja-meta">Vendedor: {l.seller}{l.own ? ' (seu)' : ''}</div>
            <div className="forja-market-foot">
              <strong>{l.price.toLocaleString('pt-BR')} {marketCurrency[l.currency] ?? l.currency}</strong>
              {l.own ? (
                <button type="button" className="forja-equip" disabled={busy !== null} onClick={() => void act('cancel', l.id)}>Cancelar</button>
              ) : (
                <button type="button" className="forja-equip" disabled={busy !== null} onClick={() => void act('buy', l.id)}>Comprar</button>
              )}
            </div>
          </article>
        ))}
      </div>
      <p className="forja-note">
        Para vender: <strong>/sell &lt;slot 1..64&gt; &lt;preço&gt; &lt;zen|bless|soul|chaos|life|creation&gt;</strong>. Banco de Joias: <strong>/jbank</strong>, <strong>/jbank deposit</strong>, <strong>/jbank withdraw</strong>. Itens comprados chegam com <strong>/market claim</strong>.
      </p>
    </div>
  );
}


type DungeonTierMeta = {
  tier: number;
  name: string;
  recommended: string;
  waves: number;
  mobsPerWave: number;
  hpMultiplier: number;
  bossName: string;
  rewards: { summary: string };
};

type DungeonRankRow = {
  rank: number;
  leaderName: string;
  partyMembers: string;
  partySize: number;
  durationMs: number;
  formattedTime: string;
  completedAt: string;
};

type DungeonData = {
  dungeon: { key: string; name: string; timeLimitMinutes: number; tiers: DungeonTierMeta[] };
  selectedTier: number;
  tierMeta: DungeonTierMeta;
  ranking: DungeonRankRow[];
};

function DungeonPanel({ onClose }: { onClose: () => void }) {
  const [tier, setTier] = useState(1);
  const [data, setData] = useState<DungeonData | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');

  const load = async (t: number) => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase()}/api/dungeons?dungeon=cripta_da_forja&tier=${t}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('falha');
      setData((await res.json()) as DungeonData);
    } catch {
      setNote('Não foi possível carregar o ranking da dungeon.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(tier);
  }, [tier]);

  const enter = (party: boolean) => {
    Social.sendPublicChatMessage(party ? `/dungeon enter ${tier} party` : `/dungeon enter ${tier}`);
    setNote(party ? `Entrando em Party no Tier ${tier}...` : `Entrando Solo no Tier ${tier}...`);
    setTimeout(() => onClose(), 350);
  };

  const leave = () => {
    Social.sendPublicChatMessage('/dungeon leave');
    setNote('Saindo da dungeon...');
  };

  const meta = data?.tierMeta;

  return (
    <div data-forja-panel="dungeon">
      <div className="forja-toolbar" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
        {[1, 2, 3, 4, 5].map(t => (
          <button
            key={t}
            type="button"
            className={tier === t ? 'forja-equip active' : 'forja-equip'}
            onClick={() => setTier(t)}
          >
            Tier {t}
          </button>
        ))}
        <button type="button" className="forja-equip" onClick={() => void load(tier)}>
          {loading ? 'Atualizando...' : 'Atualizar'}
        </button>
      </div>

      {meta ? (
        <div className="forja-summary" style={{ marginBottom: 10 }}>
          <div className="forja-card">
            <strong>Cripta da Forja — Tier {meta.tier} ({meta.name})</strong>
            <span>Rec.: {meta.recommended} · HP {meta.hpMultiplier}×</span>
          </div>
          <div className="forja-card">
            <strong>{meta.waves} Waves ({meta.mobsPerWave} mobs) + Boss</strong>
            <span>Boss: {meta.bossName} · Limite {data?.dungeon.timeLimitMinutes ?? 10} min</span>
          </div>
          <div className="forja-card">
            <strong>Recompensa (Banco de Joias)</strong>
            <span>{meta.rewards.summary}</span>
          </div>
        </div>
      ) : null}

      <div className="forja-toolbar" style={{ marginBottom: 12, gap: 8 }}>
        <button type="button" className="forja-equip active" onClick={() => enter(false)}>
          Entrar Solo
        </button>
        <button type="button" className="forja-equip" onClick={() => enter(true)}>
          Entrar Party
        </button>
        <button type="button" className="forja-equip" onClick={leave}>
          Sair da Dungeon
        </button>
        {note ? <span className="forja-note">{note}</span> : null}
      </div>

      <h3 style={{ margin: '6px 0' }}>Top 10 Mais Rápidos — Tier {tier}</h3>
      {!data || data.ranking.length === 0 ? (
        <p className="forja-note">Nenhuma conclusão registrada no Tier {tier} ainda.</p>
      ) : (
        <table style={{ width: '100%', fontSize: 12 }}>
          <thead>
            <tr>
              <th>#</th>
              <th>Líder</th>
              <th>Grupo</th>
              <th>Modo</th>
              <th>Tempo</th>
            </tr>
          </thead>
          <tbody>
            {data.ranking.map(r => (
              <tr key={`${r.rank}-${r.leaderName}-${r.completedAt}`}>
                <td>#{r.rank}</td>
                <td>{r.leaderName}</td>
                <td>{r.partyMembers}</td>
                <td>{r.partySize > 1 ? `Party (${r.partySize})` : 'Solo'}</td>
                <td><strong>{r.formattedTime}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export const ForjaHud = observer(() => {
  const inWorld = AppState.uiState === UIState.World;
  const character = Hero.name?.trim() ?? '';
  const visible = inWorld && character.length > 0;
  const open = ForjaUi.open;

  useEventBus('keyPressed', key => {
    if (!visible) return;
    if (key === 'F7') togglePanel('dungeon');
    if (key === 'F8') togglePanel('bestiary');
    if (key === 'F9') togglePanel('pass');
    if (key === 'F10') togglePanel('vip');
    if (key === 'F11') togglePanel('market');
  });

  useEffect(() => {
    if (!visible && ForjaUi.open) setPanel(null);
  }, [visible]);

  if (!visible) return null;

  return (
    <>
      <div className="forja-hud" data-forja-hud="1" onPointerDown={stopGameInput} onWheel={stopGameInput}>
        <button type="button" className={`forja-hud-btn ${open === 'bestiary' ? 'active' : ''}`} onClick={() => togglePanel('bestiary')}>
          Bestiário
          <small>F8</small>
        </button>
        <button type="button" className={`forja-hud-btn ${open === 'pass' ? 'active' : ''}`} onClick={() => togglePanel('pass')}>
          Passe
          <small>F9</small>
        </button>
        <button type="button" className={`forja-hud-btn ${open === 'vip' ? 'active' : ''}`} onClick={() => togglePanel('vip')}>
          VIP
          <small>F10</small>
        </button>
        <button type="button" className={`forja-hud-btn ${open === 'market' ? 'active' : ''}`} onClick={() => togglePanel('market')}>
          Mercado
          <small>F11</small>
        </button>
        <button type="button" className={`forja-hud-btn ${open === 'dungeon' ? 'active' : ''}`} onClick={() => togglePanel('dungeon')}>
          Dungeon
          <small>F7</small>
        </button>
      </div>
      {open === 'bestiary' ? (
        <Modal title="Bestiário & Pets" onClose={() => setPanel(null)}>
          <BestiaryPanel character={character} />
        </Modal>
      ) : null}
      {open === 'pass' ? (
        <Modal title="Passe da Forja — Temporada 1" onClose={() => setPanel(null)}>
          <PassPanel character={character} />
        </Modal>
      ) : null}
      {open === 'vip' ? (
        <Modal title="VIP Justo" onClose={() => setPanel(null)}>
          <VipPanel character={character} />
        </Modal>
      ) : null}
      {open === 'market' ? (
        <Modal title="Mercado MU FORJA" onClose={() => setPanel(null)}>
          <MarketPanel character={character} />
        </Modal>
      ) : null}
      {open === 'dungeon' ? (
        <Modal title="Dungeon Instanciada — Cripta da Forja" onClose={() => setPanel(null)}>
          <DungeonPanel onClose={() => setPanel(null)} />
        </Modal>
      ) : null}
    </>
  );
});
