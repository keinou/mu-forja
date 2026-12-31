"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MuItemSprite } from "@/components/MuItem";
import type { DropCatalog, DropEntry, DropKind, DropMonster, DropProfile, ItemCategory, ItemSource } from "@/lib/drops";

type Mode = "monstro" | "item";

function lvlIdx(level: number): number {
  return Math.max(0, Math.min(255, Math.round(level)));
}

/** Expande os grupos aleatórios por nível de um perfil usando os pools por nível. */
export function expandProfile(catalog: DropCatalog, p: DropProfile): DropEntry[] {
  const out: DropEntry[] = [...p.entries];
  const idx = lvlIdx(p.level);
  const add = (keys: string[], groupChance: number, kind: DropKind) => {
    if (groupChance <= 0 || keys.length === 0) return;
    let per = groupChance / keys.length;
    if (p.rolls > 1) per = (1 - Math.pow(1 - per / 100, p.rolls)) * 100;
    for (const k of keys) out.push({ item: k, chance: per, kind, approx: true, eligible: keys.length, groupChance });
  };
  add(catalog.pools.random[idx] ?? [], p.randomChance, "aleatorio");
  add(catalog.pools.excellent[idx] ?? [], p.excellentChance, "excellent");
  return out;
}

export function buildSources(catalog: DropCatalog): Record<string, ItemSource[]> {
  const sources: Record<string, ItemSource[]> = {};
  const push = (item: string, s: ItemSource) => {
    (sources[item] ??= []).push(s);
  };
  for (const m of catalog.monsters) {
    for (const p of m.profiles) {
      for (const e of expandProfile(catalog, p)) {
        push(e.item, { monster: m.n, chance: e.chance, kind: e.kind, maps: p.maps, approx: e.approx, note: e.note, quest: e.quest });
      }
    }
  }
  for (const q of catalog.quests) {
    push(q.item, { monster: q.monster, chance: q.chance, kind: "quest", maps: q.maps, quest: q.quest });
  }
  for (const k of Object.keys(sources)) sources[k].sort((a, b) => b.chance - a.chance || a.monster - b.monster);
  return sources;
}


const KIND_LABEL: Record<DropKind, string> = {
  monstro: "Específico do monstro",
  mapa: "Do mapa",
  aleatorio: "Aleatório por nível",
  excellent: "Excellent aleatório",
  socket: "Socket aleatório",
  joia: "Joias e raros",
  quest: "Quest",
};

const CAT_LABEL: Record<ItemCategory, string> = {
  joias: "Joias",
  armas: "Armas",
  armaduras: "Armaduras",
  asas: "Asas",
  caixas: "Caixas",
  outros: "Outros",
};

const CATS: ItemCategory[] = ["joias", "armas", "armaduras", "asas", "caixas", "outros"];
const KINDS: { id: DropKind | ""; label: string }[] = [
  { id: "", label: "Todos os tipos" },
  { id: "monstro", label: "Específico do monstro" },
  { id: "mapa", label: "Do mapa" },
  { id: "aleatorio", label: "Aleatório por nível" },
  { id: "excellent", label: "Excellent aleatório" },
  { id: "joia", label: "Joias e raros" },
  { id: "quest", label: "Quest" },
];

export function fold(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function fmtPct(v: number): string {
  if (v >= 99.995) return "100%";
  if (v >= 10) return v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
  if (v >= 1) return v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
  if (v >= 0.01) return v.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) + "%";
  if (v >= 0.0001) return v.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) + "%";
  return "< 0,0001%";
}

function fmtInt(v: number): string {
  return v.toLocaleString("pt-BR");
}

function monsterHaystack(m: DropMonster): string {
  return fold(m.name + " " + m.tags.join(" ") + " " + m.spawns.map((s) => s.map).join(" "));
}

function spawnSummary(m: DropMonster): string {
  if (m.spawns.length === 0) return "Sem spawn fixo";
  const first = m.spawns.slice(0, 3).map((s) => s.map);
  return first.join(", ") + (m.spawns.length > 3 ? " +" + (m.spawns.length - 3) : "");
}

const MISSING_SPRITES = new Set(["12-71", "12-72", "12-73", "12-74", "13-131", "13-133", "13-95"]);

function Sprite({ g, n, size = 44 }: { g: number; n: number; size?: number }) {
  if (MISSING_SPRITES.has(g + "-" + n)) {
    return (
      <span className="dl-sprite" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/items/unknown-item.svg" alt="" className="mu-sprite" draggable={false} />
      </span>
    );
  }
  return (
    <span className="dl-sprite" style={{ width: size, height: size }}>
      <MuItemSprite group={g} number={n} />
    </span>
  );
}

export function DropsClient({ catalog }: { catalog: DropCatalog }) {
  const [mode, setMode] = useState<Mode>("monstro");
  const [query, setQuery] = useState("");
  const [map, setMap] = useState("");
  const [lvlMin, setLvlMin] = useState("");
  const [lvlMax, setLvlMax] = useState("");
  const [cat, setCat] = useState<ItemCategory | "">("");
  const [kind, setKind] = useState<DropKind | "">("");
  const [monster, setMonster] = useState<number | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const monsterByNum = useMemo(() => new Map(catalog.monsters.map((m) => [m.n, m])), [catalog]);
  const sources = useMemo(() => buildSources(catalog), [catalog]);
  const sourceCount = useMemo(() => Object.values(sources).reduce((a, l) => a + l.length, 0), [sources]);

  // Deep links: ?monstro=6 ou ?monstro=bull-fighter, ?item=14-13 ou ?item=jewel-of-bless
  useEffect(() => {
    const apply = () => {
      const p = new URLSearchParams(window.location.search);
      const mq = p.get("monstro");
      const iq = p.get("item");
      if (mq) {
        const found = /^\d+$/.test(mq)
          ? catalog.monsters.find((m) => m.n === Number(mq))
          : catalog.monsters.find((m) => fold(m.name) === fold(mq.replace(/-/g, " ")));
        if (found) {
          setMode("monstro");
          setMonster(found.n);
        }
      } else if (iq) {
        const keys = Object.keys(catalog.items);
        const found = keys.includes(iq)
          ? iq
          : keys.find((k) => fold(catalog.items[k].name) === fold(iq.replace(/-/g, " ")));
        if (found) {
          setMode("item");
          setItem(found);
        }
      }
      setReady(true);
    };
    apply();
    window.addEventListener("popstate", apply);
    return () => window.removeEventListener("popstate", apply);
  }, [catalog]);

  function pushUrl(next: { monstro?: number | null; item?: string | null }) {
    const p = new URLSearchParams();
    if (next.monstro !== undefined && next.monstro !== null) p.set("monstro", String(next.monstro));
    if (next.item !== undefined && next.item !== null) p.set("item", next.item);
    const qs = p.toString();
    window.history.pushState(null, "", window.location.pathname + (qs ? "?" + qs : ""));
  }

  function openMonster(n: number) {
    setMode("monstro");
    setMonster(n);
    pushUrl({ monstro: n });
    if (window.innerWidth < 900) setTimeout(() => document.getElementById("dl-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }
  function openItem(key: string) {
    setMode("item");
    setItem(key);
    pushUrl({ item: key });
    if (window.innerWidth < 900) setTimeout(() => document.getElementById("dl-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  }

  const q = fold(query);
  const minL = lvlMin === "" ? null : Number(lvlMin);
  const maxL = lvlMax === "" ? null : Number(lvlMax);

  const monsterResults = useMemo(() => {
    return catalog.monsters.filter((m) => {
      if (q && !monsterHaystack(m).includes(q)) return false;
      if (map && !m.spawns.some((s) => s.map === map)) return false;
      if (minL !== null && m.level < minL) return false;
      if (maxL !== null && m.level > maxL) return false;
      if (kind && !m.profiles.some((p) => expandProfile(catalog, p).some((e) => e.kind === kind) || (kind === "quest" && catalog.quests.some((qd) => qd.monster === m.n)))) return false;
      if (cat && !m.profiles.some((p) => expandProfile(catalog, p).some((e) => catalog.items[e.item]?.cat === cat))) return false;
      return true;
    });
  }, [catalog, q, map, minL, maxL, kind, cat]);

  const itemResults = useMemo(() => {
    return Object.values(catalog.items)
      .filter((it) => sources[it.key]?.length)
      .filter((it) => {
        if (q && !fold(it.name + " " + CAT_LABEL[it.cat] + (it.cat === "asas" ? " wing wings asa asas" : "")).includes(q)) return false;
        if (cat && it.cat !== cat) return false;
        const src = sources[it.key] ?? [];
        if (kind && !src.some((s) => s.kind === kind)) return false;
        if (map && !src.some((s) => s.maps.includes(map) || (monsterByNum.get(s.monster)?.spawns.some((sp) => sp.map === map) ?? false))) return false;
        if (minL !== null || maxL !== null) {
          const ok = src.some((s) => {
            const m = monsterByNum.get(s.monster);
            if (!m) return false;
            if (minL !== null && m.level < minL) return false;
            if (maxL !== null && m.level > maxL) return false;
            return true;
          });
          if (!ok) return false;
        }
        return true;
      })
      .sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name));
  }, [catalog, sources, q, cat, kind, map, minL, maxL, monsterByNum]);

  const selectedMonster = monster !== null ? monsterByNum.get(monster) ?? null : null;
  const selectedItem = item ? catalog.items[item] ?? null : null;

  return (
    <div className="dl">
      <div className="dl-toolbar panel">
        <div className="dl-modes" role="tablist" aria-label="Modo de consulta">
          <button type="button" role="tab" aria-selected={mode === "monstro"} className={"dl-mode" + (mode === "monstro" ? " active" : "")} onClick={() => { setMode("monstro"); }}>
            Por monstro
          </button>
          <button type="button" role="tab" aria-selected={mode === "item"} className={"dl-mode" + (mode === "item" ? " active" : "")} onClick={() => { setMode("item"); }}>
            Por item
          </button>
        </div>
        <label className="dl-search">
          <span className="dl-label">{mode === "monstro" ? "Buscar monstro" : "Buscar item"}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={mode === "monstro" ? "Ex.: Bull Fighter, Kundun, Golden" : "Ex.: Jewel of Bless, Kris, asa"}
            aria-label={mode === "monstro" ? "Buscar monstro" : "Buscar item"}
            autoComplete="off"
          />
        </label>
        <div className="dl-filters">
          <label>
            <span className="dl-label">Mapa</span>
            <select value={map} onChange={(e) => setMap(e.target.value)}>
              <option value="">Todos os mapas</option>
              {catalog.maps.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="dl-label">Nível do monstro</span>
            <span className="dl-range">
              <input type="number" inputMode="numeric" min={0} placeholder="mín" value={lvlMin} onChange={(e) => setLvlMin(e.target.value)} aria-label="Nível mínimo do monstro" />
              <span aria-hidden="true">–</span>
              <input type="number" inputMode="numeric" min={0} placeholder="máx" value={lvlMax} onChange={(e) => setLvlMax(e.target.value)} aria-label="Nível máximo do monstro" />
            </span>
          </label>
          <label>
            <span className="dl-label">Categoria do item</span>
            <select value={cat} onChange={(e) => setCat(e.target.value as ItemCategory | "")}>
              <option value="">Todas</option>
              {CATS.map((c) => (
                <option key={c} value={c}>{CAT_LABEL[c]}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="dl-label">Tipo de drop</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as DropKind | "")}>
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>{k.label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="dl-grid">
        <aside className="dl-list panel" aria-label={mode === "monstro" ? "Monstros" : "Itens"}>
          {mode === "monstro" ? (
            <>
              <div className="dl-list-head">{monsterResults.length} {monsterResults.length === 1 ? "monstro" : "monstros"}</div>
              <ul className="dl-results">
                {monsterResults.map((m) => (
                  <li key={m.n}>
                    <button type="button" className={"dl-row" + (monster === m.n ? " active" : "")} onClick={() => openMonster(m.n)} aria-current={monster === m.n ? "true" : undefined}>
                      <span className="dl-lvl" title="Nível">{m.level}</span>
                      <span className="dl-row-main">
                        <span className="dl-row-name">{m.name}</span>
                        <span className="dl-row-sub">{spawnSummary(m)}</span>
                      </span>
                      {m.tags.length ? <span className="dl-tags">{m.tags.slice(0, 2).map((t) => <span key={t} className="dl-tag">{t}</span>)}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
              {monsterResults.length === 0 ? <p className="dl-empty">Nenhum monstro encontrado com esses filtros.</p> : null}
            </>
          ) : (
            <>
              <div className="dl-list-head">{itemResults.length} {itemResults.length === 1 ? "item" : "itens"}</div>
              <ul className="dl-results">
                {itemResults.map((it) => (
                  <li key={it.key}>
                    <button type="button" className={"dl-row" + (item === it.key ? " active" : "")} onClick={() => openItem(it.key)} aria-current={item === it.key ? "true" : undefined}>
                      <Sprite g={it.g} n={it.n} size={38} />
                      <span className="dl-row-main">
                        <span className="dl-row-name">{it.name}</span>
                        <span className="dl-row-sub">{CAT_LABEL[it.cat]} · {(sources[it.key] ?? []).length} fontes</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {itemResults.length === 0 ? <p className="dl-empty">Nenhum item encontrado com esses filtros.</p> : null}
            </>
          )}
        </aside>

        <section className="dl-detail panel" id="dl-detail" aria-live="polite">
          {mode === "monstro" ? (
            selectedMonster ? (
              <MonsterDetail m={selectedMonster} catalog={catalog} onItem={openItem} />
            ) : (
              <Intro mode="monstro" catalog={catalog} sourceCount={sourceCount} ready={ready} onMonster={openMonster} onItem={openItem} />
            )
          ) : selectedItem ? (
            <ItemDetail itemKey={selectedItem.key} catalog={catalog} sources={sources} monsterByNum={monsterByNum} onMonster={openMonster} />
          ) : (
            <Intro mode="item" catalog={catalog} sourceCount={sourceCount} ready={ready} onMonster={openMonster} onItem={openItem} />
          )}
        </section>
      </div>

      <DungeonLoot catalog={catalog} onItem={openItem} />
      <Rules catalog={catalog} />
    </div>
  );
}

function Intro({ mode, catalog, sourceCount, onMonster, onItem }: { mode: Mode; catalog: DropCatalog; sourceCount: number; ready: boolean; onMonster: (n: number) => void; onItem: (k: string) => void }) {
  const monsters = ["Bull Fighter", "Lich", "Kundun", "Golden Dragon"].map((n) => catalog.monsters.find((m) => m.name === n)).filter((m): m is DropMonster => Boolean(m));
  const items = ["14-13", "14-14", "12-15", "13-14"].filter((k) => catalog.items[k]);
  return (
    <div className="dl-intro">
      <h2>{mode === "monstro" ? "Escolha um monstro" : "Escolha um item"}</h2>
      <p>
        {mode === "monstro"
          ? "Veja o que ele dropa, com a chance de cada drop, e em quais mapas e áreas ele aparece."
          : "Veja quais monstros dropam o item, com que chance, e onde encontrar cada um."}
      </p>
      <div className="dl-suggest">
        <span className="dl-label">Monstros</span>
        <div className="dl-chips">
          {monsters.map((m) => (
            <button key={m.n} type="button" className="dl-chip" onClick={() => onMonster(m.n)}>{m.name}</button>
          ))}
        </div>
        <span className="dl-label">Itens</span>
        <div className="dl-chips">
          {items.map((k) => (
            <button key={k} type="button" className="dl-chip" onClick={() => onItem(k)}>
              <Sprite g={catalog.items[k].g} n={catalog.items[k].n} size={26} />
              {catalog.items[k].name}
            </button>
          ))}
        </div>
      </div>
      <dl className="dl-stats">
        <div><dt>Monstros</dt><dd>{catalog.counts.monsters}</dd></div>
        <div><dt>Itens dropáveis</dt><dd>{catalog.counts.items}</dd></div>
        <div><dt>Fontes de drop</dt><dd>{fmtInt(sourceCount)}</dd></div>
      </dl>
    </div>
  );
}

function KindBadge({ kind }: { kind: DropKind }) {
  return <span className={"dl-kind k-" + kind}>{KIND_LABEL[kind]}</span>;
}

function ChanceBar({ value, max }: { value: number; max: number }) {
  const w = max > 0 ? Math.max(2, Math.min(100, (Math.log10(value * 1000 + 1) / Math.log10(max * 1000 + 1)) * 100)) : 0;
  return <span className="dl-bar" aria-hidden="true"><span style={{ width: w + "%" }} /></span>;
}

function MonsterDetail({ m, catalog, onItem }: { m: DropMonster; catalog: DropCatalog; onItem: (k: string) => void }) {
  const [profileIdx, setProfileIdx] = useState(0);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  useEffect(() => { setProfileIdx(0); setShowAll({}); }, [m.n]);
  const profile = m.profiles[Math.min(profileIdx, m.profiles.length - 1)];

  const expanded = useMemo(() => expandProfile(catalog, profile), [catalog, profile]);
  const quests = catalog.quests.filter((qd) => qd.monster === m.n && (profile.maps.length === 0 || qd.maps.length === 0 || qd.maps.some((mp) => profile.maps.includes(mp))));
  const fixed = expanded.filter((e) => e.kind === "monstro" || e.kind === "mapa" || e.kind === "joia" || e.kind === "quest");
  const random = expanded.filter((e) => e.kind === "aleatorio" || e.kind === "socket");
  const excellent = expanded.filter((e) => e.kind === "excellent");
  const maxChance = Math.max(0.0001, ...expanded.map((e) => e.chance));

  const groupRandom = (list: DropEntry[]) => {
    const byCat = new Map<ItemCategory, DropEntry[]>();
    for (const e of list) {
      const c = catalog.items[e.item]?.cat ?? "outros";
      byCat.set(c, [...(byCat.get(c) ?? []), e]);
    }
    return CATS.filter((c) => byCat.has(c)).map((c) => ({ cat: c, list: byCat.get(c)!.sort((a, b) => (catalog.items[a.item]?.dropLevel ?? 0) - (catalog.items[b.item]?.dropLevel ?? 0)) }));
  };

  const renderFixed = (e: DropEntry) => {
    const it = catalog.items[e.item];
    if (!it) return null;
    return (
      <li key={e.item + e.kind + (e.quest ?? "")} className="dl-drop">
        <button type="button" className="dl-drop-btn" onClick={() => onItem(e.item)}>
          <Sprite g={it.g} n={it.n} />
          <span className="dl-drop-main">
            <span className="dl-drop-name">{it.name}</span>
            <span className="dl-drop-meta">
              <KindBadge kind={e.kind} />
              {e.quest ? <span className="dl-quest">só durante a quest “{e.quest}”</span> : null}
              {e.note ? <span className="dl-note">{e.note}</span> : null}
            </span>
          </span>
          <span className="dl-chance">
            <strong>{fmtPct(e.chance)}</strong>
            {e.approx ? <small>aprox.</small> : null}
            <ChanceBar value={e.chance} max={maxChance} />
          </span>
        </button>
      </li>
    );
  };

  return (
    <article className="dl-monster">
      <header className="dl-detail-head">
        <div>
          <h2>{m.name}</h2>
          <div className="dl-tags">{m.tags.map((t) => <span key={t} className="dl-tag">{t}</span>)}</div>
        </div>
        <dl className="dl-stats compact">
          <div><dt>Nível</dt><dd>{m.level}</dd></div>
          <div><dt>HP</dt><dd>{m.hp !== null ? fmtInt(m.hp) : "—"}</dd></div>
          <div><dt>Drops por morte</dt><dd>{m.maxDrops}</dd></div>
        </dl>
      </header>

      <section className="dl-block">
        <h3>Onde aparece</h3>
        {m.spawns.length === 0 ? <p className="dl-muted">Sem spawn fixo registrado.</p> : (
          <ul className="dl-spawns">
            {m.spawns.map((s) => (
              <li key={s.map} className={"dl-spawn" + (s.event ? " event" : "")}>
                <span className="dl-spawn-map">{s.map}</span>
                <span className="dl-spawn-info">
                  {s.areas > 0 ? s.areas + (s.areas === 1 ? " área" : " áreas") + " · " : ""}
                  {fmtInt(s.qty)} {s.qty === 1 ? "monstro" : "monstros"}
                  {s.note ? " · " + s.note : ""}
                  {s.event && !s.note ? " · evento" : ""}
                </span>
                {s.spots.length ? <span className="dl-spawn-spots">{s.spots.join(" · ")}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {m.profiles.length > 1 ? (
        <div className="dl-profiles" role="tablist" aria-label="Drops por mapa">
          <span className="dl-label">Os drops mudam conforme o mapa:</span>
          {m.profiles.map((p, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === profileIdx} className={"dl-chip" + (i === profileIdx ? " active" : "")} onClick={() => setProfileIdx(i)}>
              {p.maps.length > 2 ? p.maps.slice(0, 2).join(", ") + " +" + (p.maps.length - 2) : p.maps.join(", ") || "Sem mapa"}
            </button>
          ))}
        </div>
      ) : null}
      {profile.maps.length ? <p className="dl-muted dl-profile-maps">Drops válidos em: {profile.maps.join(", ")}.</p> : null}

      <section className="dl-block">
        <h3>Drops específicos, de mapa e joias</h3>
        {fixed.length === 0 && quests.length === 0 ? <p className="dl-muted">Nenhum drop específico: este monstro só tem os drops aleatórios por nível, joias e Zen dos grupos gerais.</p> : <ul className="dl-drops">{fixed.map(renderFixed)}{quests.map((qd) => { const qit = catalog.items[qd.item]; if (!qit) return null; return (<li key={qd.item + qd.quest} className="dl-drop"><button type="button" className="dl-drop-btn" onClick={() => onItem(qd.item)}><Sprite g={qit.g} n={qit.n} /><span className="dl-drop-main"><span className="dl-drop-name">{qit.name}</span><span className="dl-drop-meta"><KindBadge kind="quest" /><span className="dl-quest">só durante a quest “{qd.quest}”</span></span></span><span className="dl-chance"><strong>{fmtPct(qd.chance)}</strong><ChanceBar value={qd.chance} max={maxChance} /></span></button></li>); })}</ul>}
        {profile.jewelChance > 0 ? (
          <p className="dl-explain">
            Grupo de joias e raros: {fmtPct(profile.jewelChance)} por sorteio
            {profile.jewelCount > 0 ? ", dividido igualmente entre " + profile.jewelCount + " itens elegíveis no nível " + m.level + " (aproximado por item)." : ", mas nenhum item do grupo pode cair neste nível."}
          </p>
        ) : null}
      </section>

      <section className="dl-block">
        <h3>Itens aleatórios por nível</h3>
        {random.length === 0 ? (
          <p className="dl-muted">{profile.guaranteed.length ? "O drop garantido deste monstro ocupa todos os sorteios, então ele não solta itens aleatórios." : "Nenhum item aleatório elegível neste nível."}</p>
        ) : (
          <>
            <p className="dl-explain">
              {fmtPct(profile.randomChance)} de chance de cair um item aleatório por sorteio, dividido entre {profile.randomCount} itens com Drop Level entre {Math.max(0, m.level - catalog.rules.gap + 1)} e {m.level}. Valores por item são aproximados (divisão igual).
            </p>
            {groupRandom(random).map(({ cat, list }) => {
              const open = showAll[cat];
              const shown = open ? list : list.slice(0, 6);
              return (
                <div key={cat} className="dl-cat">
                  <div className="dl-cat-head"><span>{CAT_LABEL[cat]}</span><span className="dl-muted">{list.length} {list.length === 1 ? "item" : "itens"}</span></div>
                  <ul className="dl-mini">
                    {shown.map((e) => {
                      const it = catalog.items[e.item];
                      return (
                        <li key={e.item + e.kind}>
                          <button type="button" onClick={() => onItem(e.item)}>
                            <Sprite g={it.g} n={it.n} size={32} />
                            <span>{it.name}{e.kind === "socket" ? " (socket)" : ""}</span>
                            <small>DL {it.dropLevel}</small>
                            <strong>{fmtPct(e.chance)}</strong>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {list.length > 6 ? (
                    <button type="button" className="dl-more" onClick={() => setShowAll((s) => ({ ...s, [cat]: !open }))} aria-expanded={Boolean(open)}>
                      {open ? "Mostrar menos" : "Ver todos os " + list.length + " itens"}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </>
        )}
      </section>

      <section className="dl-block">
        <h3>Excellent aleatório</h3>
        {excellent.length === 0 ? (
          <p className="dl-muted">{m.level < catalog.rules.excellentDelta ? "Monstros abaixo do nível " + catalog.rules.excellentDelta + " não soltam Excellent aleatório." : "Sem Excellent aleatório para este monstro."}</p>
        ) : (
          <>
            <p className="dl-explain">{fmtPct(profile.excellentChance)} por sorteio, dividido entre {profile.excellentCount} itens (aproximado por item). O nível usado é o do monstro menos {catalog.rules.excellentDelta}.</p>
            <details className="dl-details">
              <summary>Ver os {excellent.length} itens que podem sair Excellent</summary>
              <ul className="dl-mini">
                {excellent.map((e) => {
                  const it = catalog.items[e.item];
                  return (
                    <li key={e.item}>
                      <button type="button" onClick={() => onItem(e.item)}>
                        <Sprite g={it.g} n={it.n} size={32} />
                        <span>{it.name}</span>
                        <small>DL {it.dropLevel}</small>
                        <strong>{fmtPct(e.chance)}</strong>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          </>
        )}
      </section>

      <section className="dl-block">
        <h3>Zen</h3>
        <p className="dl-muted">
          {profile.money === null
            ? "Este monstro não dropa Zen."
            : fmtPct(profile.money) + " de chance de dropar Zen. O valor é a experiência ganha na morte + " + catalog.rules.baseMoney + "."}
        </p>
      </section>
    </article>
  );
}

function ItemDetail({ itemKey, catalog, sources, monsterByNum, onMonster }: { itemKey: string; catalog: DropCatalog; sources: Record<string, ItemSource[]>; monsterByNum: Map<number, DropMonster>; onMonster: (n: number) => void }) {
  const it = catalog.items[itemKey];
  const [kind, setKind] = useState<DropKind | "">("");
  useEffect(() => setKind(""), [itemKey]);
  const all = sources[itemKey] ?? [];
  const list = kind ? all.filter((s) => s.kind === kind) : all;
  const sorted = [...list].sort((a, b) => {
    const randomKinds: DropKind[] = ["aleatorio", "excellent", "socket"];
    if (randomKinds.includes(a.kind) && randomKinds.includes(b.kind)) {
      const la = monsterByNum.get(a.monster)?.level ?? 0;
      const lb = monsterByNum.get(b.monster)?.level ?? 0;
      if (la !== lb) return la - lb;
    }
    return b.chance - a.chance;
  });
  const kinds = [...new Set(all.map((s) => s.kind))];
  const maxChance = Math.max(0.0001, ...all.map((s) => s.chance));
  return (
    <article className="dl-item">
      <header className="dl-detail-head">
        <div className="dl-item-title">
          <Sprite g={it.g} n={it.n} size={72} />
          <div>
            <h2>{it.name}</h2>
            <div className="dl-tags">
              <span className="dl-tag">{CAT_LABEL[it.cat]}</span>
              <span className="dl-tag">Drop Level {it.dropLevel}{it.maxDropLevel !== null ? " até " + it.maxDropLevel : ""}</span>
            </div>
          </div>
        </div>
        <dl className="dl-stats compact">
          <div><dt>Fontes</dt><dd>{all.length}</dd></div>
          <div><dt>Melhor chance</dt><dd>{all.length ? fmtPct(Math.max(...all.map((s) => s.chance))) : "—"}</dd></div>
        </dl>
      </header>
      {kinds.length > 1 ? (
        <div className="dl-chips dl-kind-filter">
          <button type="button" className={"dl-chip" + (kind === "" ? " active" : "")} onClick={() => setKind("")}>Todas as fontes</button>
          {kinds.map((k) => (
            <button key={k} type="button" className={"dl-chip" + (kind === k ? " active" : "")} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
          ))}
        </div>
      ) : null}
      <p className="dl-explain">
        Ordenado pela maior chance. Drops aleatórios por nível ficam agrupados e seguem do monstro de menor nível para o maior. Chances marcadas como aproximadas vêm de um grupo dividido igualmente entre os itens elegíveis.
      </p>
      <ul className="dl-sources">
        {sorted.map((s, i) => {
          const m = monsterByNum.get(s.monster);
          if (!m) return null;
          const maps = m.spawns.map((sp) => sp.map + (sp.areas > 0 ? " (" + sp.areas + (sp.areas === 1 ? " área" : " áreas") + ")" : ""));
          return (
            <li key={s.monster + s.kind + i + s.maps.join()} className="dl-source">
              <button type="button" className="dl-source-btn" onClick={() => onMonster(m.n)}>
                <span className="dl-lvl">{m.level}</span>
                <span className="dl-drop-main">
                  <span className="dl-drop-name">{m.name}</span>
                  <span className="dl-drop-meta">
                    <KindBadge kind={s.kind} />
                    {s.quest ? <span className="dl-quest">quest “{s.quest}”</span> : null}
                    {s.maps.length && s.maps.length < m.spawns.length ? <span className="dl-note">em {s.maps.join(", ")}</span> : null}
                  </span>
                  <span className="dl-source-maps">{maps.slice(0, 5).join(" · ")}{maps.length > 5 ? " · +" + (maps.length - 5) : ""}</span>
                </span>
                <span className="dl-chance">
                  <strong>{fmtPct(s.chance)}</strong>
                  {s.approx ? <small>aprox.</small> : null}
                  <ChanceBar value={s.chance} max={maxChance} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {sorted.length === 0 ? <p className="dl-empty">Nenhuma fonte com esse tipo de drop.</p> : null}
    </article>
  );
}

function DungeonLoot({ catalog, onItem }: { catalog: DropCatalog; onItem: (k: string) => void }) {
  return (
    <section className="panel dl-dungeon" aria-labelledby="dl-dungeon-title">
      <h2 id="dl-dungeon-title">Cripta da Forja — loot por tier</h2>
      <p className="dl-muted">
        A recompensa da Dungeon não cai dos monstros: cada participante recebe um sorteio próprio ao derrotar o Lorde Gorgon. Zen é garantido em todos os tiers. Detalhes no <Link href="/docs#dungeon">guia da Dungeon</Link>.
      </p>
      <div className="docs-table-wrap">
        <table className="docs-table dl-dungeon-table">
          <thead>
            <tr>
              <th>Recompensa</th>
              {catalog.dungeon.map((t) => <th key={t.tier}>T{t.tier}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Zen (100%)</td>
              {catalog.dungeon.map((t) => <td key={t.tier}>{t.zen}</td>)}
            </tr>
            {catalog.dungeon[0].rows.map((r, idx) => (
              <tr key={r.item}>
                <td>
                  <span className="dl-dungeon-item">
                    {r.item === "Item Excellent" ? null : <Sprite g={r.g} n={r.n} size={28} />}
                    {r.item}
                  </span>
                </td>
                {catalog.dungeon.map((t) => {
                  const row = t.rows[idx];
                  return <td key={t.tier}>{row.chance}% · {row.qty}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Rules({ catalog }: { catalog: DropCatalog }) {
  return (
    <section className="panel dl-rules" aria-labelledby="dl-rules-title">
      <h2 id="dl-rules-title">Como as chances são calculadas</h2>
      <ul className="docs-ul">
        <li>Cada morte faz um ou mais sorteios de drop (normalmente 1). Os grupos garantidos (100%) saem primeiro; os demais disputam o sorteio pela chance configurada. Quando a soma das chances passa de 100%, elas são normalizadas pela soma.</li>
        <li>Item aleatório por nível: entram os itens marcados como dropáveis cujo Drop Level está entre nível do monstro − {catalog.rules.gap - 1} e o nível do monstro (janela de {catalog.rules.gap}), respeitando o Drop Level máximo do item. O item é sorteado por igual entre eles.</li>
        <li>Excellent aleatório: mesma regra, usando o nível do monstro − {catalog.rules.excellentDelta}, sem itens socket.</li>
        <li>O nível do item dropado é (nível do monstro − Drop Level) ÷ 3, limitado ao nível máximo do item.</li>
        <li>Drops de quest só acontecem enquanto a quest da classe está ativa.</li>
        <li>As chances consideram a taxa de drop padrão, sem bônus de VIP ou itens. Dados lidos da configuração atual do servidor.</li>
      </ul>
    </section>
  );
}
