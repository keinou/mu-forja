import './style.less';
import { observer } from 'mobx-react-lite';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import {
  NODE_BY_ID,
  PASSIVE_CATALOG,
  PassiveTree,
  REGION_META,
  nodeCost,
  regionColor,
  type PassiveNode,
} from '@/modules/passiveTree/passiveTree';

function fmtZen(n: number): string {
  return n.toLocaleString('pt-BR');
}

function kindLabel(kind: PassiveNode['kind']): string {
  switch (kind) {
    case 'start': return 'Início da Classe';
    case 'small': return 'Nó Menor';
    case 'notable': return 'Nó Notável';
    case 'keystone': return 'Pedra-Chave';
    case 'socket': return 'Engaste de Joia';
  }
}

function nodeRadius(kind: PassiveNode['kind']): number {
  switch (kind) {
    case 'start': return 26;
    case 'keystone': return 24;
    case 'notable': return 17;
    case 'socket': return 16;
    default: return 11;
  }
}

const CENTER = 1000;
const DEFAULT_ZOOM = 0.41;

export const PassiveTreeWindow = observer(function PassiveTreeWindow() {
  const [selectedId, setSelectedId] = useState<number>(1);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [confirmRespec, setConfirmRespec] = useState<boolean>(false);

  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const draggingRef = useRef<{ active: boolean; sx: number; sy: number; px: number; py: number; moved: boolean }>({
    active: false, sx: 0, sy: 0, px: 0, py: 0, moved: false,
  });

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (ev.key === 'Escape' && PassiveTree.open) {
        ev.preventDefault();
        ev.stopPropagation();
        PassiveTree.setOpen(false);
        return;
      }

      if (!inInput && (ev.code === 'BracketLeft' || ev.key === '[')) {
        ev.preventDefault();
        ev.stopPropagation();
        PassiveTree.toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    if (PassiveTree.open) {
      setSelectedId(PassiveTree.startNodeId);
      setPan({ x: 0, y: 0 });
      setZoom(DEFAULT_ZOOM);
      setConfirmRespec(false);
    }
  }, [PassiveTree.open, PassiveTree.startNodeId]);

  const searchLower = search.trim().toLowerCase();

  const matchingIds = useMemo(() => {
    if (!searchLower && regionFilter === 'all') return null;
    const set = new Set<number>();
    for (const n of PASSIVE_CATALOG.nodes) {
      const regOk = regionFilter === 'all' || n.region === regionFilter;
      const textOk =
        !searchLower ||
        n.name.toLowerCase().includes(searchLower) ||
        n.desc.toLowerCase().includes(searchLower) ||
        n.region.toLowerCase().includes(searchLower);
      if (regOk && textOk) set.add(n.id);
    }
    return set;
  }, [searchLower, regionFilter]);

  if (!PassiveTree.open) return null;

  const selected = NODE_BY_ID.get(selectedId) ?? PASSIVE_CATALOG.nodes[0];
  const hovered = hoveredId != null ? NODE_BY_ID.get(hoveredId) ?? null : null;

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y, moved: false };
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = draggingRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;
    setPan({ x: d.px + dx, y: d.py + dy });
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (draggingRef.current.active) {
      draggingRef.current.active = false;
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
    }
  };

  const onWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setZoom(z => Math.max(0.28, Math.min(1.6, +(z * factor).toFixed(3))));
  };

  const resetCamera = () => {
    setZoom(DEFAULT_ZOOM);
    setPan({ x: 0, y: 0 });
  };

  const onNodeClick = (node: PassiveNode) => {
    if (draggingRef.current.moved) return;
    setSelectedId(node.id);
    setConfirmRespec(false);
  };

  const onNodeDoubleClick = (node: PassiveNode) => {
    if (PassiveTree.canAllocate(node.id)) PassiveTree.allocate(node.id);
  };

  const canAlloc = PassiveTree.canAllocate(selected.id);
  const canDealloc = PassiveTree.canDeallocate(selected.id);
  const isAlloc = PassiveTree.isAllocated(selected.id);
  const cost = nodeCost(selected);

  return (
    <div
      className="pt-backdrop"
      onContextMenu={e => e.preventDefault()}
      onKeyDown={e => e.stopPropagation()}
    >
      <div className="pt-window">
        <header className="pt-header">
          <div className="pt-title-block">
            <span className="pt-crest">✦</span>
            <div>
              <h1 className="pt-title">ÁRVORE PASSIVA DA FORJA</h1>
              <div className="pt-subtitle">
                Resets {PassiveTree.fromResets}/100 · Master {PassiveTree.fromMaster}/20 · Bestiário {PassiveTree.fromBestiary}/7 · PvP: bônus 50%
              </div>
            </div>
          </div>

          <div className="pt-points-box">
            <div className="pt-points-avail">
              <span className="pt-points-num">{PassiveTree.available}</span>
              <span className="pt-points-lbl">disponíveis</span>
            </div>
            <div className="pt-points-meta">
              {PassiveTree.spent} gastos / {PassiveTree.earned} ganhos (máx. {PASSIVE_CATALOG.maxPoints})
            </div>
          </div>

          <button
            type="button"
            className="pt-close-btn"
            onClick={() => PassiveTree.setOpen(false)}
            title="Fechar ([ ou ESC)"
          >
            ✕
          </button>
        </header>

        <div className="pt-toolbar">
          <div className="pt-filters">
            <button
              type="button"
              className={`pt-pill ${regionFilter === 'all' ? 'active' : ''}`}
              onClick={() => setRegionFilter('all')}
            >
              Todos (308)
            </button>
            {Object.entries(REGION_META).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                className={`pt-pill ${regionFilter === key ? 'active' : ''}`}
                onClick={() => setRegionFilter(key)}
              >
                <span className="pt-dot" style={{ background: meta.color }} />
                {meta.label}
              </button>
            ))}
          </div>

          <div className="pt-tools-right">
            <input
              type="text"
              className="pt-search"
              placeholder="Buscar nó, bônus ou Pedra-Chave..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => e.stopPropagation()}
            />
            <div className="pt-zoom-group">
              <button type="button" className="pt-btn-sm" onClick={() => setZoom(z => Math.max(0.28, +(z / 1.15).toFixed(2)))}>−</button>
              <span className="pt-zoom-val">{Math.round(zoom * 100)}%</span>
              <button type="button" className="pt-btn-sm" onClick={() => setZoom(z => Math.min(1.6, +(z * 1.15).toFixed(2)))}>+</button>
              <button type="button" className="pt-btn-sm" onClick={resetCamera}>Centralizar</button>
            </div>
          </div>
        </div>

        <div className="pt-body">
          <div className="pt-canvas-wrap">
            <svg
              className="pt-svg"
              viewBox="-600 -420 1200 840"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onWheel={onWheel}
            >
              <defs>
                <radialGradient id="ptBgGlow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#261c12" stopOpacity="0.95" />
                  <stop offset="65%" stopColor="#140f0a" stopOpacity="0.98" />
                  <stop offset="100%" stopColor="#090705" stopOpacity="1" />
                </radialGradient>
                <filter id="ptGoldGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <rect x="-2400" y="-2400" width="4800" height="4800" fill="url(#ptBgGlow)" />

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom}) translate(${-CENTER}, ${-CENTER})`}>
                {[220, 480, 740, 940].map(r => (
                  <circle
                    key={r}
                    cx={CENTER}
                    cy={CENTER}
                    r={r}
                    fill="none"
                    stroke="#3b2d1c"
                    strokeOpacity={0.35}
                    strokeWidth={1.6}
                    strokeDasharray="8 10"
                  />
                ))}

                {PASSIVE_CATALOG.edges.map(([aId, bId]) => {
                  const a = NODE_BY_ID.get(aId);
                  const b = NODE_BY_ID.get(bId);
                  if (!a || !b) return null;
                  const aAlloc = PassiveTree.isAllocated(aId);
                  const bAlloc = PassiveTree.isAllocated(bId);
                  const bothAlloc = aAlloc && bAlloc;
                  const oneAlloc = aAlloc || bAlloc;
                  const dimmed = matchingIds && !matchingIds.has(aId) && !matchingIds.has(bId);
                  return (
                    <line
                      key={`${aId}-${bId}`}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={bothAlloc ? '#ffd257' : oneAlloc ? '#b58d3d' : '#4a3a26'}
                      strokeWidth={bothAlloc ? 5 : oneAlloc ? 3.2 : 2.1}
                      strokeOpacity={dimmed ? 0.14 : bothAlloc ? 0.96 : oneAlloc ? 0.72 : 0.48}
                    />
                  );
                })}

                {PASSIVE_CATALOG.nodes.map(node => {
                  const r = nodeRadius(node.kind);
                  const alloc = PassiveTree.isAllocated(node.id);
                  const reach = PassiveTree.isReachable(node.id);
                  const isSel = selected.id === node.id;
                  const dimmed = matchingIds && !matchingIds.has(node.id);
                  const strokeCol = alloc
                    ? '#ffd257'
                    : reach
                      ? '#d9a94c'
                      : node.kind === 'keystone'
                        ? '#d85a44'
                        : regionColor(node.region);
                  const fillCol = alloc
                    ? node.kind === 'keystone'
                      ? '#592318'
                      : '#473416'
                    : node.kind === 'start'
                      ? '#2e2214'
                      : '#17120d';

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      className="pt-node"
                      opacity={dimmed ? 0.18 : 1}
                      onClick={() => onNodeClick(node)}
                      onDoubleClick={() => onNodeDoubleClick(node)}
                      onMouseEnter={() => setHoveredId(node.id)}
                      onMouseLeave={() => setHoveredId(h => (h === node.id ? null : h))}
                    >
                      {isSel && (
                        <circle
                          r={r + 8}
                          fill="none"
                          stroke="#fff0b8"
                          strokeWidth={3}
                          strokeDasharray="6 4"
                        />
                      )}
                      {node.kind === 'keystone' ? (
                        <polygon
                          points={`0,${-r} ${r},0 0,${r} ${-r},0`}
                          fill={fillCol}
                          stroke={strokeCol}
                          strokeWidth={alloc ? 4 : 2.8}
                          filter={alloc ? 'url(#ptGoldGlow)' : undefined}
                        />
                      ) : node.kind === 'socket' ? (
                        <rect
                          x={-r * 0.85}
                          y={-r * 0.85}
                          width={r * 1.7}
                          height={r * 1.7}
                          rx={4}
                          fill={fillCol}
                          stroke={strokeCol}
                          strokeWidth={alloc ? 3.5 : 2.4}
                        />
                      ) : (
                        <circle
                          r={r}
                          fill={fillCol}
                          stroke={strokeCol}
                          strokeWidth={alloc ? 3.8 : reach ? 2.6 : 1.8}
                          filter={alloc ? 'url(#ptGoldGlow)' : undefined}
                        />
                      )}

                      {(node.kind === 'keystone' || node.kind === 'start' || (node.kind === 'notable' && zoom >= 0.65)) && (
                        <text
                          y={r + 18}
                          textAnchor="middle"
                          className={`pt-node-lbl ${node.kind}`}
                        >
                          {node.name}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>

            {hovered && (
              <div className="pt-tooltip">
                <div className="pt-tt-head">
                  <span className="pt-tt-name">{hovered.name}</span>
                  <span className="pt-tt-kind">{kindLabel(hovered.kind)}</span>
                </div>
                <div className="pt-tt-eff">✦ {hovered.desc}</div>
              </div>
            )}

            <div className="pt-legend">
              <span>Arrastar: mover</span>
              <span>Roda: zoom</span>
              <span>Duplo clique: alocar</span>
              <span>Atalho: [</span>
            </div>
          </div>

          <aside className="pt-inspector">
            <div className="pt-ins-card">
              <div className="pt-ins-badge-row">
                <span className={`pt-ins-kind ${selected.kind}`}>{kindLabel(selected.kind)}</span>
                <span className="pt-ins-branch">
                  {REGION_META[selected.region]?.label ?? selected.region}
                </span>
              </div>
              <h2 className="pt-ins-name">{selected.name}</h2>
              <div className="pt-ins-state">
                {isAlloc
                  ? '● Alocado neste personagem'
                  : PassiveTree.isReachable(selected.id)
                    ? '◐ Disponível (conectado à sua árvore)'
                    : '○ Bloqueado (conecte um nó adjacente)'}
              </div>

              <div className="pt-ins-effects">
                <div className="pt-ins-eff-row">✦ {selected.desc}</div>
                {selected.effects.some(e => e.pvpFactor < 1) && (
                  <div className="pt-ins-eff-row muted">• Em PvP: bônus reduzido a 50%</div>
                )}
              </div>

              <div className="pt-ins-actions">
                {selected.kind !== 'start' && !isAlloc && (
                  <button
                    type="button"
                    className="pt-btn-primary"
                    disabled={!canAlloc || PassiveTree.busy}
                    onClick={() => PassiveTree.allocate(selected.id)}
                  >
                    Alocar Nó ({cost} pt)
                  </button>
                )}

                {selected.kind !== 'start' && isAlloc && (
                  <button
                    type="button"
                    className="pt-btn-warn"
                    disabled={!canDealloc || PassiveTree.busy}
                    onClick={() => PassiveTree.deallocate(selected.id)}
                  >
                    Remover Nó ({fmtZen(PassiveTree.respecNodeCost)} Zen)
                  </button>
                )}
              </div>
            </div>

            <div className="pt-respec-card">
              <div className="pt-respec-title">Respec Total</div>
              <div className="pt-respec-info">
                {PassiveTree.freeRespec
                  ? '1º Respec de lançamento GRATUITO disponível!'
                  : `Custo: 1 Jewel of Creation + ${fmtZen(PassiveTree.respecAllCost)} Zen`}
              </div>
              <div className="pt-respec-meta">
                Safezone apenas · Usados hoje: {PassiveTree.respecCountToday}/{PassiveTree.maxRespecsPerDay}
              </div>
              {!confirmRespec ? (
                <button
                  type="button"
                  className="pt-btn-danger"
                  disabled={PassiveTree.spent <= 0 || PassiveTree.busy}
                  onClick={() => setConfirmRespec(true)}
                >
                  Resetar Árvore Inteira
                </button>
              ) : (
                <div className="pt-confirm-row">
                  <button
                    type="button"
                    className="pt-btn-danger"
                    onClick={() => {
                      setConfirmRespec(false);
                      PassiveTree.respecAll();
                    }}
                  >
                    Confirmar Respec
                  </button>
                  <button
                    type="button"
                    className="pt-btn-sm"
                    onClick={() => setConfirmRespec(false)}
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>

            {PassiveTree.statusText && (
              <div className={`pt-status ${PassiveTree.statusError ? 'err' : 'ok'}`}>
                {PassiveTree.statusText}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
});
