"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  COLLECTION_CAPS,
  COLLECTION_CATEGORIES,
  TIER_MULT,
  type AccountCollectionSummary,
  type CollectionCatalog,
  type CollectionEntry,
} from "@/lib/collectionTypes";
import "./collection.css";

function tierLabel(t: number): string {
  switch (t) {
    case 0: return "Base";
    case 1: return "+9";
    case 2: return "+13";
    case 3: return "Exc";
    case 4: return "Anc";
    default: return "Não registrado";
  }
}

function bonusLabel(e: CollectionEntry, tier: number): string {
  const mult = TIER_MULT[Math.max(0, Math.min(4, tier))] ?? 1;
  const val = e.baseWeight * mult;
  if (e.kind === "arma") return "+" + val.toFixed(2) + " Dano";
  if (e.kind === "pet") return "+" + (val * 5).toFixed(0) + " HP";
  return "+" + val.toFixed(2) + " DEF";
}

export function AccountCollection({
  catalog,
  summary,
}: {
  catalog: CollectionCatalog | null;
  summary: AccountCollectionSummary | null;
}) {
  const [view, setView] = useState<"items" | "sets">("items");
  const [cat, setCat] = useState<string>(COLLECTION_CATEGORIES[0].id);
  const [query, setQuery] = useState<string>("");

  const entries = catalog?.entries ?? [];
  const sets = catalog?.sets ?? [];
  const tiers = summary?.tiers ?? {};

  const catStats = useMemo(() => {
    const map: Record<string, { reg: number; total: number }> = {};
    for (const c of COLLECTION_CATEGORIES) map[c.id] = { reg: 0, total: 0 };
    for (const e of entries) {
      if (!map[e.category]) map[e.category] = { reg: 0, total: 0 };
      map[e.category].total++;
      if (tiers[e.id] !== undefined && tiers[e.id] >= 0) map[e.category].reg++;
    }
    return map;
  }, [entries, tiers]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => (q ? e.name.toLowerCase().includes(q) : e.category === cat));
  }, [entries, cat, query]);

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sets
      .filter((s) => !q || s.name.toLowerCase().includes(q))
      .map((s) => {
        const done = s.pieces.filter((pid) => {
          const t = tiers[pid];
          if (t === undefined || t < 0) return false;
          return s.setType === "ancient" ? t >= 4 : true;
        }).length;
        return { ...s, done, total: s.pieces.length, complete: s.pieces.length > 0 && done === s.pieces.length };
      });
  }, [sets, tiers, query]);

  if (!catalog || !summary) {
    return (
      <div className="panel empty">
        <p>Não foi possível carregar sua Coleção da Forja agora.</p>
      </div>
    );
  }

  const pctAll = summary.totalEntries > 0 ? Math.round((summary.registeredCount / summary.totalEntries) * 100) : 0;
  const pctDef = Math.min(100, Math.round((summary.bonusDef / COLLECTION_CAPS.def) * 100));
  const pctHp = Math.min(100, Math.round((summary.bonusHp / COLLECTION_CAPS.hp) * 100));
  const pctDmg = Math.min(100, Math.round((summary.bonusDmg / COLLECTION_CAPS.dmg) * 100));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: "var(--font-display)", color: "var(--gold)" }}>Coleção da Forja</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--muted)" }}>
            Progresso exclusivo da sua conta · Bônus ativos em todos os seus personagens (50% no PvP). Abra no jogo com <kbd className="docs-kbd">N</kbd> ou <code>/colecao</code>.
          </p>
        </div>
        <Link href="/docs/colecao" className="btn btn-ghost">Regras & Tabela Completa</Link>
      </div>

      <div className="col-summary-grid">
        <div className="col-stat-card">
          <small>Progresso da Conta</small>
          <div className="col-stat-val">
            {summary.registeredCount} / {summary.totalEntries} <span>{pctAll}%</span>
          </div>
          <div className="col-bar"><div className="col-bar-fill col-bar-all" style={{ width: pctAll + "%" }} /></div>
        </div>
        <div className="col-stat-card">
          <small>Defesa (Teto +{COLLECTION_CAPS.def})</small>
          <div className="col-stat-val">
            +{summary.bonusDef} <span>PvP: +{Math.floor(summary.bonusDef / 2)}</span>
          </div>
          <div className="col-bar"><div className="col-bar-fill col-bar-def" style={{ width: pctDef + "%" }} /></div>
        </div>
        <div className="col-stat-card">
          <small>HP Máximo (Teto +{COLLECTION_CAPS.hp})</small>
          <div className="col-stat-val">
            +{summary.bonusHp} <span>Sets: {summary.normalSetsDone}N / {summary.ancientSetsDone}A</span>
          </div>
          <div className="col-bar"><div className="col-bar-fill col-bar-hp" style={{ width: pctHp + "%" }} /></div>
        </div>
        <div className="col-stat-card">
          <small>Dano (Teto +{COLLECTION_CAPS.dmg})</small>
          <div className="col-stat-val">
            +{summary.bonusDmg} <span>PvP: +{Math.floor(summary.bonusDmg / 2)}</span>
          </div>
          <div className="col-bar"><div className="col-bar-fill col-bar-dmg" style={{ width: pctDmg + "%" }} /></div>
        </div>
      </div>

      <div className="col-toolbar">
        <div className="col-view-tabs">
          <button type="button" className={"col-tab-btn" + (view === "items" ? " active" : "")} onClick={() => setView("items")}>
            Itens ({catalog.entries.length})
          </button>
          <button type="button" className={"col-tab-btn" + (view === "sets" ? " active" : "")} onClick={() => setView("sets")}>
            Sets ({catalog.sets.length})
          </button>
        </div>
        <input
          type="search"
          className="col-search"
          placeholder="Buscar item ou set..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {view === "items" ? (
        <>
          <div className="col-cat-pills">
            {COLLECTION_CATEGORIES.map((c) => {
              const st = catStats[c.id] ?? { reg: 0, total: 0 };
              return (
                <button
                  key={c.id}
                  type="button"
                  className={"col-cat-pill" + (!query.trim() && cat === c.id ? " active" : "")}
                  onClick={() => { setQuery(""); setCat(c.id); }}
                >
                  {c.label} <small>{st.reg}/{st.total}</small>
                </button>
              );
            })}
          </div>
          <div className="col-items-grid">
            {filteredEntries.map((e) => {
              const t = tiers[e.id];
              const registered = t !== undefined && t >= 0;
              return (
                <div key={e.id} className={"col-item-card " + (registered ? "tier-" + t : "empty")}>
                  <div className="col-sprite">
                    <img src={"/images/items/muemu_season_6/" + e.group + "-" + e.number + ".jpg"} alt={e.name} loading="lazy" />
                  </div>
                  <div className="col-item-info">
                    <div className="col-item-name" title={e.name}>{e.name}</div>
                    <div className="col-item-meta">
                      <span className={"col-tier col-tier-" + (registered ? t : "none")}>
                        {registered ? tierLabel(t) : "Vazio"}
                      </span>
                      <span style={{ color: "#c9b896" }}>{registered ? bonusLabel(e, t) : bonusLabel(e, 0)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="col-sets-grid">
          {filteredSets.map((s) => (
            <div key={s.id} className={"col-set-card" + (s.complete ? " done" : "")}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ color: "#f1e1c0", fontSize: 13.5 }}>{s.name}</strong>
                <span className={"col-tier " + (s.setType === "ancient" ? "col-tier-4" : "col-tier-0")}>
                  {s.setType === "ancient" ? "Ancient" : "Normal"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 12, color: "#b6a58b" }}>
                <span>{s.done} / {s.total} peças</span>
                <span style={{ color: "#f1cb79", fontWeight: 600 }}>+{s.bonusDef} DEF · +{s.bonusHp} HP</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
