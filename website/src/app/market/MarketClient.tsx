"use client";
import { JewelBankControls } from "@/components/JewelBankControls";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MuItemHover, MuItemSprite, itemTone, type MuItem } from "@/components/MuItem";
import { BagGrid } from "@/components/BagGrid";
import { SellPanel, type SellableItem } from "@/components/SellPanel";

type Listing = {
  id: number;
  seller: string;
  itemName: string;
  itemGroup: number;
  itemNumber: number;
  itemLevel: number;
  durability: number;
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

type Bank = { bless: number; soul: number; chaos: number; life: number; creation: number; zen: number };

type Overview = {
  listings: Listing[];
  character: string | null;
  missing?: boolean;
  jewelBank?: Bank;
  pendingDeliveries?: number;
  ownListings?: Listing[];
};

type CharOpt = { name: string; className: string | null };

type BagChar = { id: string; name: string; className: string; inventory: SellableItem[]; equipment: SellableItem[] };

const currencyLabel: Record<string, string> = {
  zen: "Zen",
  bless: "Bless",
  soul: "Soul",
  chaos: "Chaos",
  life: "Life",
  creation: "Creation",
};


function listingItem(l: Listing): MuItem {
  const lines = (l.optionsSummary || "")
    .split(/[;|]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => !/^(ancient|luck|skill|excellent)$/i.test(t) && !/^op[cç][aã]o/i.test(t))
    .map((text) => ({ text, kind: l.excellentCount > 0 ? "excellent" : l.isAncient ? "ancient" : "option" }));
  return {
    name: l.itemName,
    level: l.itemLevel,
    group: l.itemGroup,
    number: l.itemNumber,
    durability: l.durability,
    skill: l.hasSkill,
    luck: l.hasLuck,
    optionLevel: l.optionLevel,
    excellentCount: l.excellentCount,
    ancient: l.isAncient,
    sockets: l.socketCount,
    lines,
  };
}

const fmt = (n: number) => n.toLocaleString("pt-BR");

export function MarketClient({
  characters,
  loggedIn = false,
  loginName = null,
  myCharacters = [],
}: {
  characters: CharOpt[];
  loggedIn?: boolean;
  loginName?: string | null;
  myCharacters?: CharOpt[];
}) {
  const [character, setCharacter] = useState(loggedIn && myCharacters.length ? myCharacters[0].name : "");
  const [q, setQ] = useState("");
  const [currency, setCurrency] = useState("");
  const [excellent, setExcellent] = useState(false);
  const [category, setCategory] = useState("all");
  const [luck, setLuck] = useState(false);
  const [skill, setSkill] = useState(false);
  const [ancient, setAncient] = useState(false);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [bags, setBags] = useState<BagChar[] | null>(null);
  const [bagError, setBagError] = useState("");
  const [sellChar, setSellChar] = useState("");
  const [picked, setPicked] = useState<SellableItem | null>(null);
  const [soldIds, setSoldIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (currency) params.set("currency", currency);
    if (excellent) params.set("excellent", "1");
    if (category !== "all") params.set("category", category);
    if (luck) params.set("luck", "1");
    if (skill) params.set("skill", "1");
    if (ancient) params.set("ancient", "1");
    if (character) params.set("character", character);
    try {
      const res = await fetch("/api/market?" + params.toString(), { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) throw new Error("falha");
      setData((await res.json()) as Overview);
      setError("");
    } catch {
      setError("Não foi possível carregar o mercado agora.");
    }
  }, [q, currency, excellent, character, category, luck, skill, ancient]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  const loadBags = useCallback(async () => {
    try {
      const res = await fetch("/api/account/bag", { cache: "no-store", credentials: "same-origin" });
      if (res.status === 401) { setBagError("Faça login para vender."); return; }
      if (!res.ok) throw new Error("falha");
      const data = (await res.json()) as { characters: BagChar[] };
      setBags(data.characters);
      setBagError("");
      setSellChar((prev) => prev || data.characters[0]?.name || "");
    } catch {
      setBagError("Não foi possível carregar sua mochila agora.");
    }
  }, []);

  useEffect(() => {
    if (mode === "sell" && loggedIn) void loadBags();
  }, [mode, loggedIn, loadBags]);

  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vender") === "1") setMode("sell");
  }, []);

  const canAct = Boolean(character) || loggedIn;

  const act = async (kind: "buy" | "cancel", id: number) => {
    if (!canAct) {
      setNote("Faça login ou escolha o seu personagem antes de comprar ou cancelar.");
      return;
    }
    setBusy(id);
    try {
      const res = await fetch("/api/market/" + kind, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(character ? { character, listingId: id } : { listingId: id }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      setNote(body.message ?? (res.ok ? "Operação concluída." : "Não foi possível concluir."));
      await load();
    } catch {
      setNote("Não foi possível concluir a operação agora.");
    } finally {
      setBusy(null);
    }
  };

  const bank = data?.jewelBank;
  const listings = data?.listings ?? [];

  return (
    <div className="market">
      <div className="market-modes" role="tablist" aria-label="Mercado">
        <button type="button" role="tab" aria-selected={mode === "buy"} className={mode === "buy" ? "active" : ""} onClick={() => setMode("buy")}>Comprar</button>
        <button type="button" role="tab" aria-selected={mode === "sell"} className={mode === "sell" ? "active" : ""} onClick={() => setMode("sell")}>Vender Item</button>
      </div>
      {mode === "sell" ? (
        <SellDrawer
          loggedIn={loggedIn}
          bags={bags}
          bagError={bagError}
          sellChar={sellChar}
          setSellChar={(n) => { setSellChar(n); setPicked(null); }}
          picked={picked}
          setPicked={setPicked}
          soldIds={soldIds}
          onListed={(msg, id) => {
            setSoldIds((prev) => [...prev, id]);
            setPicked(null);
            setNote(msg);
            void loadBags();
            void load();
          }}
          note={note}
        />
      ) : null}
      <div hidden={mode === "sell"}>
      {loggedIn ? (
        <div className="session-banner">
          <span>Conectado como <b>{loginName}</b>. Seu Banco de Joias e seus anúncios já estão vinculados à sua conta.</span>
          <Link href="/account?tab=market">Ver na Minha Conta →</Link>
        </div>
      ) : (
        <div className="session-banner muted">
          <span>Você está como visitante. <Link href="/login?next=/market">Entre na sua conta</Link> para comprar com 1 clique e ver seu Banco de Joias.</span>
        </div>
      )}
      <div className="panel market-filters">
        {loggedIn ? (
          <label className="field">
            <span>Comprar com o personagem</span>
            <select value={character} onChange={(e) => setCharacter(e.target.value)}>
              {myCharacters.length === 0 ? <option value="">Conta {loginName} (sem personagens)</option> : null}
              {myCharacters.map((c) => (
                <option key={c.name} value={c.name}>{c.name}{c.className ? " · " + c.className : ""}</option>
              ))}
            </select>
          </label>
        ) : (
          <label className="field">
            <span>Meu personagem</span>
            <select value={character} onChange={(e) => setCharacter(e.target.value)}>
              <option value="">Visitante (somente ver)</option>
              {characters.map((c) => (
                <option key={c.name} value={c.name}>{c.name}{c.className ? " · " + c.className : ""}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field market-search">
          <span>Buscar</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome do item, opção ou vendedor" />
        </label>
        <div className="field market-currency">
          <span id="market-currency-label">Moeda</span>
          <div className="currency-pills" role="group" aria-labelledby="market-currency-label">
            <button type="button" className={currency === "" ? "on" : ""} aria-pressed={currency === ""} onClick={() => setCurrency("")}>Todas</button>
            {Object.entries(currencyLabel).map(([k, v]) => (
              <button key={k} type="button" className={currency === k ? "on" : ""} aria-pressed={currency === k} onClick={() => setCurrency(k)}>{v}</button>
            ))}
          </div>
        </div>
        <div className="field market-currency">
          <span id="market-category-label">Tipo</span>
          <div className="currency-pills" role="group" aria-labelledby="market-category-label">
            {[
              ["all", "Todos"],
              ["weapon", "Armas"],
              ["armor", "Sets e Escudos"],
              ["wing", "Asas, Pets e Anéis"],
              ["jewel", "Joias"],
              ["other", "Outros"],
            ].map(([k, label]) => (
              <button key={k} type="button" className={category === k ? "on" : ""} aria-pressed={category === k} onClick={() => setCategory(k)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="field market-currency">
          <span id="market-status-label">Status</span>
          <div className="currency-pills" role="group" aria-labelledby="market-status-label">
            <button type="button" className={excellent ? "on" : ""} aria-pressed={excellent} onClick={() => setExcellent((v) => !v)}>Excellent</button>
            <button type="button" className={luck ? "on" : ""} aria-pressed={luck} onClick={() => setLuck((v) => !v)}>Luck</button>
            <button type="button" className={skill ? "on" : ""} aria-pressed={skill} onClick={() => setSkill((v) => !v)}>Skill</button>
            <button type="button" className={ancient ? "on" : ""} aria-pressed={ancient} onClick={() => setAncient((v) => !v)}>Ancient</button>
          </div>
        </div>
        <button className="btn btn-gold" type="button" onClick={() => void load()}>Atualizar</button>
      </div>

      {canAct && bank ? (
        <div className="panel market-bank">
          <strong>Banco de Joias · {loggedIn ? "conta " + loginName : data?.character}</strong>
          <span>Bless <b>{bank.bless}</b></span>
          <span>Soul <b>{bank.soul}</b></span>
          <span>Chaos <b>{bank.chaos}</b></span>
          <span>Life <b>{bank.life}</b></span>
          <span>Creation <b>{bank.creation}</b></span>
          <span>Zen <b>{fmt(bank.zen)}</b></span>
          <span>Entregas pendentes <b>{data?.pendingDeliveries ?? 0}</b></span>
          <span>Meus anúncios <b>{data?.ownListings?.length ?? 0}</b></span>
          {loggedIn ? <div className="market-bank-controls"><JewelBankControls bank={bank} characters={myCharacters.map((c) => c.name)} defaultCharacter={character || myCharacters[0]?.name} onBankUpdated={() => void load()} /></div> : null}
        </div>
      ) : null}

      {error ? <p className="market-error">{error}</p> : null}
      {note ? <p className="market-note">{note}</p> : null}

      <div className="market-grid">
        {listings.length === 0 ? <div className="panel empty">Nenhum anúncio ativo com esses filtros.</div> : null}
        {listings.map((l) => (
          <article key={l.id} className={"panel market-card" + (l.excellentCount > 0 ? " excellent" : "") + (l.isAncient ? " ancient" : "") + (l.own ? " own" : "")}>
            <div className="market-card-head">
              <MuItemHover item={listingItem(l)} className="market-sprite">
                <MuItemSprite group={l.itemGroup} number={l.itemNumber} level={l.itemLevel} alt={l.itemName} />
              </MuItemHover>
              <h3 className={itemTone(listingItem(l))}>{l.isAncient ? "Ancient " : l.excellentCount > 0 ? "Excellent " : ""}{l.itemName}{l.itemLevel > 0 ? " +" + l.itemLevel : ""}</h3>
              <span className="market-id">#{l.id}</span>
            </div>
            <div className="market-badges">
              {l.own ? <span className="market-badge own">Seu anúncio</span> : null}
              {l.excellentCount > 0 ? <span className="market-badge exc">Excellent x{l.excellentCount}</span> : null}
              {l.isAncient ? <span className="market-badge anc">Ancient</span> : null}
              {l.hasSkill ? <span className="market-badge">Skill</span> : null}
              {l.hasLuck ? <span className="market-badge">Luck</span> : null}
              {l.optionLevel > 0 ? <span className="market-badge">Opção +{l.optionLevel * 4}</span> : null}
              {l.socketCount > 0 ? <span className="market-badge">Sockets {l.socketCount}</span> : null}
            </div>
            <p className="market-summary">{l.optionsSummary}</p>
            <p className="market-seller">Vendedor: {l.seller}</p>
            <div className="market-card-foot">
              <span className={"market-price cur-" + l.currency}>{fmt(l.price)} {currencyLabel[l.currency] ?? l.currency}</span>
              {l.own ? (
                <button className="btn btn-sm market-cancel" type="button" disabled={busy !== null} onClick={() => void act("cancel", l.id)}>Cancelar</button>
              ) : (
                <button className="btn btn-gold btn-sm" type="button" disabled={busy !== null || !canAct} onClick={() => void act("buy", l.id)}>Comprar</button>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="panel market-help">
        <h3>Comandos no jogo</h3>
        <ul>
          <li>Você também pode anunciar pela aba <b>Vender Item</b>, clicando no item da mochila. No jogo, <code>/sell &lt;slot 1..64&gt; &lt;preço&gt; &lt;moeda&gt;</code> faz o mesmo.</li>
          <li><code>/jbank</code> — mostra o Banco de Joias. <code>/jbank deposit &lt;moeda&gt; [qtd]</code> e <code>/jbank withdraw &lt;moeda&gt; &lt;qtd&gt;</code> guardam e sacam joias ou Zen.</li>
          <li><code>/market buy &lt;id&gt;</code>, <code>/market cancel &lt;id&gt;</code> e <code>/market claim</code> — compra, cancela e recebe itens comprados ou devolvidos.</li>
        </ul>
      </div>

      </div>

    </div>
  );
}

function SellDrawer(props: {
  loggedIn: boolean;
  bags: BagChar[] | null;
  bagError: string;
  sellChar: string;
  setSellChar: (n: string) => void;
  picked: SellableItem | null;
  setPicked: (it: SellableItem | null) => void;
  soldIds: string[];
  onListed: (msg: string, id: string) => void;
  note: string;
}) {
  if (!props.loggedIn) {
    return (
      <div className="panel sell-login">
        <h2>Vender Item</h2>
        <p>Entre na sua conta para ver a mochila dos seus personagens e anunciar um item com 1 clique.</p>
        <Link href="/login?next=/market?vender=1" className="btn btn-ember">Entrar</Link>
      </div>
    );
  }
  const current = props.bags?.find((c) => c.name === props.sellChar) ?? props.bags?.[0] ?? null;
  const bag = (current?.inventory ?? []).filter((it) => !it.id || !props.soldIds.includes(it.id));
  const extended = bag.some((it) => it.slot >= 76 && it.slot < 204);
  return (
    <div className="sell-drawer">
      <div className="sell-drawer-bar">
        <div>
          <h2>Vender Item</h2>
          <p>Escolha o personagem, clique no item da mochila e anuncie. O personagem precisa estar offline.</p>
        </div>
        {props.bags && props.bags.length > 0 ? (
          <label className="field">
            <span>Personagem</span>
            <select value={current?.name ?? ""} onChange={(e) => props.setSellChar(e.target.value)}>
              {props.bags.map((c) => (
                <option key={c.id} value={c.name}>{c.name} · {c.className}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {props.note ? <p className="market-note" role="status">{props.note}</p> : null}
      {props.bagError ? <p className="market-error">{props.bagError}</p> : null}
      {props.bags && props.bags.length === 0 ? <div className="panel empty">Esta conta ainda não tem personagens.</div> : null}
      {current ? (
        <div className="sell-drawer-body">
          <div className="sell-drawer-bag">
            <h3>Mochila de {current.name}</h3>
            <BagGrid items={bag} selectedId={props.picked?.id ?? null} onSelect={(it) => props.setPicked(it)} start={12} count={64} numbered />
            {extended ? (
              <>
                <h3>Inventário estendido</h3>
                <BagGrid items={bag} selectedId={props.picked?.id ?? null} onSelect={(it) => props.setPicked(it)} start={76} count={128} numbered={false} />
              </>
            ) : null}
          </div>
          <SellPanel item={props.picked} characterName={current.name} onClear={() => props.setPicked(null)} onListed={props.onListed} />
        </div>
      ) : !props.bags && !props.bagError ? <div className="panel empty">Carregando mochila…</div> : null}
    </div>
  );
}
