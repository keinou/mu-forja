"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import type { TreeCatalog, TreeNode } from "@/lib/passiveTree";

const REGION_COLOR: Record<string, string> = {
  "Início": "#f2cb7c",
  Guerra: "#d9521e",
  "Bastião": "#d49b42",
  Arcano: "#72c4f0",
  "Precisão": "#e5b254",
  Caos: "#c79ad6",
  Fortuna: "#f0c850",
  Keystone: "#e06259",
  Joia: "#c9bba6",
};

const KIND_LABEL: Record<TreeNode["kind"], string> = {
  start: "Início de classe",
  small: "Nó menor",
  notable: "Notável",
  keystone: "Keystone",
  socket: "Engaste de Joia",
};

function radius(kind: TreeNode["kind"]) {
  switch (kind) {
    case "start": return 26;
    case "keystone": return 24;
    case "notable": return 17;
    case "socket": return 16;
    default: return 11;
  }
}

const CENTER = 1000;
const FIT = 0.36;

export function PassiveTreeViewer({ catalog, allocated, highlightLabel }: { catalog: TreeCatalog; allocated?: number[]; highlightLabel?: string }) {
  const [region, setRegion] = useState("all");
  const [kind, setKind] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(FIT);
  const drag = useRef({ active: false, sx: 0, sy: 0, px: 0, py: 0, moved: false });

  const byId = useMemo(() => new Map(catalog.nodes.map((n) => [n.id, n])), [catalog]);
  const alloc = useMemo(() => new Set(allocated ?? []), [allocated]);
  const regions = useMemo(() => {
    const seen: string[] = [];
    for (const n of catalog.nodes) if (!seen.includes(n.region)) seen.push(n.region);
    return seen;
  }, [catalog]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q && region === "all" && kind === "all") return null;
    const set = new Set<number>();
    for (const n of catalog.nodes) {
      if (region !== "all" && n.region !== region) continue;
      if (kind !== "all" && n.kind !== kind) continue;
      if (q && !(n.name.toLowerCase().includes(q) || n.description.toLowerCase().includes(q) || n.region.toLowerCase().includes(q))) continue;
      set.add(n.id);
    }
    return set;
  }, [catalog, q, region, kind]);

  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(FIT);
  }, [allocated]);

  const shown = hover != null ? byId.get(hover) : selected != null ? byId.get(selected) : undefined;

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y, moved: false };
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d.active) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;
    setPan({ x: d.px + dx, y: d.py + dy });
  };
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current.active) {
      drag.current.active = false;
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };
  const onWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setZoom((z) => Math.max(0.2, Math.min(1.8, +(z * f).toFixed(3))));
  };

  return (
    <div className="ptree">
      <div className="ptree-toolbar">
        <div className="ptree-filters" role="group" aria-label="Filtrar por região">
          <button type="button" className={"ptree-pill" + (region === "all" ? " active" : "")} onClick={() => setRegion("all")}>Todas as regiões</button>
          {regions.map((r) => (
            <button key={r} type="button" className={"ptree-pill" + (region === r ? " active" : "")} onClick={() => setRegion(r)}>
              <span className="ptree-dot" style={{ background: REGION_COLOR[r] ?? "#d49b42" }} />
              {r === "Keystone" ? "Keystones" : r}
            </button>
          ))}
        </div>
        <div className="ptree-tools">
          <select className="ptree-select" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filtrar por tipo de nó">
            <option value="all">Todos os tipos</option>
            <option value="start">Inícios de classe</option>
            <option value="small">Nós menores</option>
            <option value="notable">Notáveis</option>
            <option value="keystone">Keystones</option>
            <option value="socket">Engastes</option>
          </select>
          <input className="ptree-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar nó ou bônus..." aria-label="Buscar nó" />
          <div className="ptree-zoom">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.2, +(z / 1.2).toFixed(3)))} aria-label="Diminuir zoom">−</button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(1.8, +(z * 1.2).toFixed(3)))} aria-label="Aumentar zoom">+</button>
            <button type="button" onClick={() => { setZoom(FIT); setPan({ x: 0, y: 0 }); }}>Centralizar</button>
          </div>
        </div>
      </div>

      <div className="ptree-stage">
        <svg
          className="ptree-svg"
          viewBox="-560 -400 1120 800"
          role="img"
          aria-label="Árvore Passiva da Forja"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onWheel={onWheel}
        >
          <defs>
            <radialGradient id="ptreeBg" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="#1d1814" />
              <stop offset="100%" stopColor="#0b0908" />
            </radialGradient>
          </defs>
          <rect x="-3000" y="-3000" width="6000" height="6000" fill="url(#ptreeBg)" />
          <g transform={"translate(" + pan.x + "," + pan.y + ") scale(" + zoom + ") translate(" + -CENTER + "," + -CENTER + ")"}>
            {[230, 480, 740, 950].map((r) => (
              <circle key={r} cx={CENTER} cy={CENTER} r={r} fill="none" stroke="#d49b42" strokeOpacity={0.12} strokeWidth={2} strokeDasharray="10 12" />
            ))}
            {catalog.edges.map(([a, b]) => {
              const na = byId.get(a);
              const nb = byId.get(b);
              if (!na || !nb) return null;
              const both = alloc.has(a) && alloc.has(b);
              const dim = matches && !matches.has(a) && !matches.has(b);
              return (
                <line key={a + "-" + b} x1={na.x} y1={na.y} x2={nb.x} y2={nb.y}
                  stroke={both ? "#f2cb7c" : "#6b5436"} strokeWidth={both ? 6 : 3} strokeOpacity={dim ? 0.12 : both ? 0.95 : 0.6} />
              );
            })}
            {catalog.nodes.map((n) => {
              const r = radius(n.kind);
              const on = alloc.has(n.id);
              const dim = matches ? !matches.has(n.id) : false;
              const stroke = on ? "#f2cb7c" : n.kind === "keystone" ? "#d9521e" : REGION_COLOR[n.region] ?? "#d49b42";
              const fill = on ? "#5a3d14" : n.kind === "start" ? "#2a2016" : "#14110f";
              const sel = selected === n.id;
              return (
                <g key={n.id} transform={"translate(" + n.x + "," + n.y + ")"} className="ptree-node" opacity={dim ? 0.16 : n.enabled ? 1 : 0.4}
                  onClick={() => { if (!drag.current.moved) setSelected(n.id); }}
                  onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover((h) => (h === n.id ? null : h))}>
                  {sel ? <circle r={r + 9} fill="none" stroke="#f3ece1" strokeWidth={3} strokeDasharray="6 5" /> : null}
                  {n.kind === "keystone" ? (
                    <polygon points={"0," + -r + " " + r + ",0 0," + r + " " + -r + ",0"} fill={fill} stroke={stroke} strokeWidth={on ? 4 : 3} />
                  ) : n.kind === "socket" ? (
                    <rect x={-r * 0.8} y={-r * 0.8} width={r * 1.6} height={r * 1.6} rx={3} fill={fill} stroke={stroke} strokeWidth={on ? 4 : 2.5} transform="rotate(45)" />
                  ) : (
                    <circle r={r} fill={fill} stroke={stroke} strokeWidth={on ? 4 : 2.2} />
                  )}
                  {n.kind === "start" || n.kind === "keystone" ? (
                    <text y={r + 20} textAnchor="middle" className={"ptree-label " + n.kind}>{n.kind === "start" ? n.classStart ?? n.name : n.name}</text>
                  ) : null}
                </g>
              );
            })}
          </g>
        </svg>

        <aside className="ptree-info" aria-live="polite">
          {shown ? (
            <>
              <span className={"ptree-kind " + shown.kind}>{KIND_LABEL[shown.kind]}</span>
              <h3>{shown.name}</h3>
              <p className="ptree-region">{shown.region}{shown.classStart ? " · " + shown.classStart : ""}</p>
              <p className="ptree-desc">{shown.description}</p>
              {shown.pvpHalf ? <p className="ptree-pvp">Em PvP este bônus vale 50%.</p> : null}
              {!shown.enabled ? <p className="ptree-pvp">Indisponível no momento.</p> : null}
              {allocated ? <p className="ptree-state">{alloc.has(shown.id) ? "Alocado neste personagem" : "Não alocado"}</p> : null}
            </>
          ) : (
            <>
              <span className="ptree-kind">Somente leitura</span>
              <h3>{highlightLabel ?? "Explore a árvore"}</h3>
              <p className="ptree-desc">Arraste para mover, use a roda do mouse para o zoom e clique em um nó para ver o bônus. {matches ? matches.size + " nós correspondem ao filtro." : catalog.nodes.length + " nós no total."}</p>
            </>
          )}
        </aside>
      </div>
      <p className="ptree-hint">Arrastar: mover · Roda: zoom · Clique: detalhes{matches ? " · " + matches.size + " nós no filtro" : ""}</p>
    </div>
  );
}
