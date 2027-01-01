"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { JewelBankChips, type Bank } from "@/components/JewelBankChips";
import { JewelBankControls } from "@/components/JewelBankControls";
import { itemRarityClass, MuItemHover, MuItemSprite, type MuItem } from "@/components/MuItem";
import { BagGrid } from "@/components/BagGrid";
import { SellPanel } from "@/components/SellPanel";
import { AccountBestiary, type BestiaryBook } from "@/components/AccountBestiary";
import { AccountPassiveTree } from "@/components/AccountPassiveTree";
import { AccountCollection } from "@/components/AccountCollection";
import type { AccountCollectionSummary, CollectionCatalog } from "@/lib/collectionTypes";
import type { CharacterTree, TreeCatalog } from "@/lib/passiveTree";

type EquippedItem = {
  id?: string;
  slot: number;
  slotLabel: string;
  name: string;
  level: number;
  skill: boolean;
  luck: boolean;
  optionLevel: number;
  excellentCount: number;
  ancient: boolean;
  sockets: number;
  group: number;
  number: number;
  width: number;
  height: number;
  durability: number;
  maxDurability: number;
  lines: { text: string; kind: string }[];
};

export type AccountCharacterView = {
  id: string;
  name: string;
  className: string;
  family: string;
  level: number;
  masterLevel: number;
  resets: number;
  experience: number;
  levelUpPoints: number;
  zen: number;
  map: string;
  pkState: "Hero" | "Normal" | "Outlaw";
  pkCount: number;
  isDL: boolean;
  stats: { str: number; agi: number; vit: number; ene: number; cmd: number };
  equipment: EquippedItem[];
  inventory: EquippedItem[];
};

type Listing = { id: number; itemName: string; itemLevel: number; price: number; currency: string; excellentCount: number; isAncient: boolean; seller: string };
type Delivery = { id: number; reason: string; itemName: string; createdAt: string };

export type AccountView = {
  loginName: string;
  email: string | null;
  registrationDate: string | null;
  vipTier: number;
  vipTierName: string;
  vipExpiresAt: string | null;
  jewelBank: Bank;
  pendingDeliveries: number;
};

const SLOTS = [
  { slot: 0, label: "Mão esquerda" },
  { slot: 1, label: "Mão direita" },
  { slot: 2, label: "Elmo" },
  { slot: 3, label: "Armadura" },
  { slot: 4, label: "Calça" },
  { slot: 5, label: "Luvas" },
  { slot: 6, label: "Botas" },
  { slot: 7, label: "Asas" },
  { slot: 8, label: "Pet" },
  { slot: 9, label: "Pendant" },
  { slot: 10, label: "Anel 1" },
  { slot: 11, label: "Anel 2" },
];

const glyph: Record<string, string> = { dw: "✦", dk: "⚔", elf: "➶", mg: "✧", dl: "♛", sum: "☾", rf: "✊", other: "◆" };
const fmt = (n: number) => n.toLocaleString("pt-BR");
const currencyLabel: Record<string, string> = { zen: "Zen", bless: "Bless", soul: "Soul", chaos: "Chaos", life: "Life", creation: "Creation" };


const PORTRAIT: Record<string, string> = {
  dw: "dark-wizard",
  dk: "dark-knight",
  elf: "elf",
  mg: "magic-gladiator",
  dl: "dark-lord",
  sum: "summoner",
  rf: "rage-fighter",
};

function portraitSrc(family: string) {
  return "/images/characters/muonline-web-" + (PORTRAIT[family] ?? "dark-knight") + ".webp";
}

const PAPERDOLL: { slot: number; label: string; area: string }[] = [
  { slot: 8, label: "Pet", area: "pet" },
  { slot: 2, label: "Elmo", area: "helm" },
  { slot: 7, label: "Asas", area: "wing" },
  { slot: 0, label: "Mão esq.", area: "left" },
  { slot: 3, label: "Armadura", area: "armor" },
  { slot: 1, label: "Mão dir.", area: "right" },
  { slot: 5, label: "Luvas", area: "gloves" },
  { slot: 4, label: "Calça", area: "pants" },
  { slot: 6, label: "Botas", area: "boots" },
  { slot: 9, label: "Colar", area: "pendant" },
  { slot: 10, label: "Anel", area: "ringl" },
  { slot: 11, label: "Anel", area: "ringr" },
];

function asMu(it: EquippedItem): MuItem {
  return it;
}

function Paperdoll({ equipment }: { equipment: EquippedItem[] }) {
  const bySlot = new Map(equipment.map((it) => [it.slot, it]));
  return (
    <div className="paperdoll-frame" aria-label="Equipamentos">
      <div className="paperdoll">
        {PAPERDOLL.map((s) => {
          const it = bySlot.get(s.slot);
          const rarity = it ? " " + itemRarityClass(it) : "";
          return (
            <div key={s.slot} className={"pd-slot pd-" + s.area + (it ? " filled" + rarity : "")} data-slot={s.slot}>
              {!it ? <span className="pd-label">{s.label}</span> : null}
              {it ? (
                <MuItemHover item={asMu(it)} className="pd-item">
                  <MuItemSprite group={it.group} number={it.number} level={it.level} alt={it.name} />
                  {it.level > 0 ? <span className="inv-lvl">+{it.level}</span> : null}
                </MuItemHover>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type Feedback = { kind: "ok" | "bad"; text: string } | null;

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
  return { ok: res.ok && data.ok !== false, message: data.message ?? (res.ok ? "Concluído." : "Não foi possível concluir.") };
}

function itemClass(it: EquippedItem) {
  if (it.ancient) return "it-ancient";
  if (it.excellentCount > 0) return "it-excellent";
  if (it.level >= 7) return "it-high";
  if (it.luck || it.skill || it.optionLevel > 0) return "it-option";
  return "it-normal";
}

function CharacterCard({ c, onChanged }: { c: AccountCharacterView; onChanged: () => void }) {
  const [pts, setPts] = useState({ str: "", agi: "", vit: "", ene: "", cmd: "" });
  const [fb, setFb] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [picked, setPicked] = useState<EquippedItem | null>(null);
  const [soldIds, setSoldIds] = useState<string[]>([]);
  const [sellNote, setSellNote] = useState("");
  const bag = (c.inventory ?? []).filter((it) => !it.id || !soldIds.includes(it.id));

  const statDefs: { key: keyof typeof pts; label: string; full: string; value: number }[] = [
    { key: "str", label: "FOR", full: "Força", value: c.stats.str },
    { key: "agi", label: "AGI", full: "Agilidade", value: c.stats.agi },
    { key: "vit", label: "VIT", full: "Vitalidade", value: c.stats.vit },
    { key: "ene", label: "ENE", full: "Energia", value: c.stats.ene },
    ...(c.isDL ? [{ key: "cmd" as const, label: "CMD", full: "Comando", value: c.stats.cmd }] : []),
  ];
  const maxStat = Math.max(100, ...statDefs.map((s) => s.value));

  async function addStats(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = { characterId: c.id };
    for (const s of statDefs) body[s.key] = Number(pts[s.key] || 0);
    const r = await postJson("/api/account/add-stats", body);
    setFb({ kind: r.ok ? "ok" : "bad", text: r.message });
    if (r.ok) {
      setPts({ str: "", agi: "", vit: "", ene: "", cmd: "" });
      onChanged();
    }
    setBusy(false);
  }

  async function clearPk() {
    setBusy(true);
    const r = await postJson("/api/account/clear-pk", { characterId: c.id });
    setFb({ kind: r.ok ? "ok" : "bad", text: r.message });
    if (r.ok) onChanged();
    setBusy(false);
  }

  async function resetStats() {
    setBusy(true);
    const r = await postJson("/api/account/reset-stats", { characterId: c.id });
    setFb({ kind: r.ok ? "ok" : "bad", text: r.message });
    setConfirmReset(false);
    if (r.ok) onChanged();
    setBusy(false);
  }

  return (
    <article className="panel panel-ornate char-card" data-character={c.name}>
      <header className="char-head">
        <div className={"char-portrait fam-" + c.family}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={portraitSrc(c.family)} alt={c.className} />
        </div>
        <div className="char-id">
          <h3>{c.name}</h3>
          <span className="char-class">{c.className}</span>
        </div>
        <div className="char-levels">
          <span><small>Level</small><b>{c.level}</b></span>
          <span><small>Master</small><b>{c.masterLevel}</b></span>
          <span><small>Resets</small><b>{c.resets}</b></span>
        </div>
      </header>

      <div className="char-body">
        <div className="char-col">
          <dl className="char-facts">
            <div><dt>Mapa</dt><dd>{c.map}</dd></div>
            <div><dt>Zen</dt><dd className="gold-text">{fmt(c.zen)}</dd></div>
            <div><dt>Experiência</dt><dd>{fmt(c.experience)}</dd></div>
            <div><dt>Pontos livres</dt><dd className="pts-free">{fmt(c.levelUpPoints)}</dd></div>
            <div><dt>Estado PK</dt><dd><span className={"pk-badge pk-" + c.pkState.toLowerCase()}>{c.pkState}{c.pkCount > 0 ? " · " + c.pkCount + " kills" : ""}</span></dd></div>
          </dl>

          <h4 className="char-subtitle">Atributos</h4>
          <div className="stat-grid">
            {statDefs.map((s) => (
              <div className="stat-row" key={s.key}>
                <span className="stat-label" title={s.full}>{s.label}</span>
                <span className="stat-bar"><i style={{ width: Math.min(100, (s.value / maxStat) * 100) + "%" }} /></span>
                <b className="stat-value">{fmt(s.value)}</b>
              </div>
            ))}
          </div>
        </div>

        <div className="char-col char-gear">
          <div className="gear-row">
            <div>
              <h4 className="char-subtitle" style={{ marginTop: 0 }}>Equipamentos</h4>
              <Paperdoll equipment={c.equipment} />
            </div>
            <div>
              <h4 className="char-subtitle" style={{ marginTop: 0 }}>Inventário <small>clique em um item para anunciar</small></h4>
              <BagGrid items={bag} selectedId={picked?.id ?? null} onSelect={(it) => { setPicked(it as EquippedItem); setSellNote(""); }} start={12} count={64} numbered />
            </div>
          <div className="sell-inline">
            <SellPanel
              item={picked}
              characterName={c.name}
              onClear={() => setPicked(null)}
              onListed={(msg, id) => {
                setSoldIds((prev) => [...prev, id]);
                setPicked(null);
                setSellNote(msg);
                onChanged();
              }}
            />
            {sellNote ? <p className="alert ok" role="status">{sellNote}</p> : null}
          </div>
          </div>
          {(c.inventory ?? []).some((it) => it.slot >= 76) ? (
            <>
              <h4 className="char-subtitle">Inventário estendido</h4>
              <BagGrid items={bag} selectedId={picked?.id ?? null} onSelect={(it) => { setPicked(it as EquippedItem); setSellNote(""); }} start={76} count={Math.max(32, Math.ceil((Math.max(...(c.inventory ?? []).map((it) => it.slot)) - 75) / 8) * 8)} numbered={false} />
            </>
          ) : null}
        </div>
      </div>

      <footer className="char-actions">
        <h4 className="char-subtitle">Ações do Personagem</h4>
        <div className="actions-grid">
          <form className="action-box" onSubmit={addStats}>
            <strong>Distribuir Pontos</strong>
            <small>{fmt(c.levelUpPoints)} ponto(s) livre(s)</small>
            <div className="pts-inputs">
              {statDefs.map((s) => (
                <label key={s.key}>
                  <span>{s.label}</span>
                  <input type="number" min={0} inputMode="numeric" value={pts[s.key]} placeholder="0" aria-label={"Pontos em " + s.full}
                    onChange={(e) => setPts((p) => ({ ...p, [s.key]: e.target.value }))} />
                </label>
              ))}
            </div>
            <button className="btn btn-gold btn-sm" type="submit" disabled={busy || c.levelUpPoints <= 0}>Distribuir</button>
          </form>
          <div className="action-box">
            <strong>Limpar PK</strong>
            <small>Custa 500.000 Zen do inventário. {c.pkState === "Outlaw" ? "Este personagem está PK." : "Disponível apenas para personagens PK."}</small>
            <button className="btn btn-crimson btn-sm" type="button" disabled={busy || c.pkState !== "Outlaw"} onClick={() => void clearPk()}>Limpar PK</button>
          </div>
          <div className="action-box">
            <strong>Resetar Pontos</strong>
            <small>Volta FOR/AGI/VIT/ENE/CMD aos valores base e devolve os pontos investidos.</small>
            {confirmReset ? (
              <div className="confirm-row">
                <button className="btn btn-crimson btn-sm" type="button" disabled={busy} onClick={() => void resetStats()}>Confirmar</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setConfirmReset(false)}>Cancelar</button>
              </div>
            ) : (
              <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => setConfirmReset(true)}>Resetar Pontos</button>
            )}
          </div>
        </div>
        {fb ? <div className={"alert " + fb.kind} role="status" style={{ marginTop: 14, marginBottom: 0 }}>{fb.text}</div> : null}
        <p className="char-note">As ações pelo site só funcionam com o personagem offline.</p>
      </footer>
    </article>
  );
}

function PasswordForm() {
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [fb, setFb] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await postJson("/api/auth/password", f);
    setFb({ kind: r.ok ? "ok" : "bad", text: r.message });
    if (r.ok) setF({ currentPassword: "", newPassword: "", confirm: "" });
    setBusy(false);
  }
  return (
    <form className="panel panel-ornate password-form" onSubmit={submit} noValidate>
      <h3 className="block-title" style={{ fontSize: 22 }}>Trocar Senha</h3>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>A nova senha vale para o site, o client PC e o client web.</p>
      {fb ? <div className={"alert " + fb.kind} role="status">{fb.text}</div> : null}
      <div className="field">
        <label htmlFor="cur-pass">Senha atual</label>
        <input id="cur-pass" type="password" autoComplete="current-password" maxLength={20} value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="new-pass">Nova senha</label>
          <input id="new-pass" type="password" autoComplete="new-password" maxLength={20} value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} />
          <div className="hint">De 4 a 20 caracteres.</div>
        </div>
        <div className="field">
          <label htmlFor="conf-pass">Confirmar nova senha</label>
          <input id="conf-pass" type="password" autoComplete="new-password" maxLength={20} value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
        </div>
      </div>
      <button className="btn btn-gold" type="submit" disabled={busy}>{busy ? "Salvando..." : "Salvar nova senha"}</button>
    </form>
  );
}

export function AccountClient(props: {
  account: AccountView;
  characters: AccountCharacterView[];
  ownListings: Listing[];
  deliveries: Delivery[];
  bestiaryBooks: Record<string, BestiaryBook>;
  bestiaryCharacter?: string;
  bestiaryTier?: string;
  bestiaryQuery?: string;
  passiveCatalog?: TreeCatalog | null;
  passiveTrees?: CharacterTree[];
  collectionCatalog?: CollectionCatalog | null;
  collectionSummary?: AccountCollectionSummary | null;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get("tab");
  const [tab, setTab] = useState<"chars" | "market" | "bestiary" | "arvore" | "colecao" | "security">(initial === "market" || initial === "security" || initial === "bestiary" || initial === "arvore" || initial === "colecao" ? initial : "chars");
  const a = props.account;

  const switchTab = (t: typeof tab) => {
    setTab(t);
    router.replace(t === "chars" ? "/account" : "/account?tab=" + t, { scroll: false });
  };

  async function cancel(id: number) {
    const r = await postJson("/api/market/cancel", { listingId: id });
    alert(r.message);
    router.refresh();
  }

  return (
    <div className="account">
      <div className="panel panel-ornate account-bar">
        <div className="account-id">
          <span className="side-avatar lg">{a.loginName.slice(0, 2).toUpperCase()}</span>
          <div>
            <small>Conta</small>
            <strong>{a.loginName}</strong>
            <span className={"vip-badge vip-" + a.vipTier}>VIP {a.vipTierName}</span>
          </div>
        </div>
        <div className="account-bank">
          <small>Banco de Joias</small>
          <JewelBankChips bank={a.jewelBank} compact />
        </div>
        <div className="account-pending">
          <small>Entregas pendentes</small>
          <b>{a.pendingDeliveries}</b>
          <span>resgate no jogo com /market claim</span>
        </div>
      </div>

      <div className="tabs account-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "chars"} className={"tab" + (tab === "chars" ? " active" : "")} onClick={() => switchTab("chars")}>Meus Personagens</button>
        <button type="button" role="tab" aria-selected={tab === "market"} className={"tab" + (tab === "market" ? " active" : "")} onClick={() => switchTab("market")}>Meu Mercado & Banco de Joias</button>
        <button type="button" role="tab" aria-selected={tab === "bestiary"} className={"tab" + (tab === "bestiary" ? " active" : "")} onClick={() => switchTab("bestiary")}>Bestiário & Pets</button>
        <button type="button" role="tab" aria-selected={tab === "arvore"} className={"tab" + (tab === "arvore" ? " active" : "")} onClick={() => switchTab("arvore")}>Árvore Passiva</button>
        <button type="button" role="tab" aria-selected={tab === "colecao"} className={"tab" + (tab === "colecao" ? " active" : "")} onClick={() => switchTab("colecao")}>Coleção da Forja</button>
        <button type="button" role="tab" aria-selected={tab === "security"} className={"tab" + (tab === "security" ? " active" : "")} onClick={() => switchTab("security")}>Segurança</button>
      </div>

      {tab === "chars" ? (
        props.characters.length ? (
          <div className="char-list">
            {props.characters.map((c) => (
              <CharacterCard key={c.id} c={c} onChanged={() => router.refresh()} />
            ))}
          </div>
        ) : (
          <div className="panel empty">Esta conta ainda não tem personagens. Crie um dentro do jogo!</div>
        )
      ) : null}

      {tab === "market" ? (
        <div className="account-market">
          <div className="panel panel-ornate" style={{ padding: 22 }}>
            <div className="panel-title"><h3>Banco de Joias</h3><Link href="/market">Ir ao Mercado →</Link></div>
            <JewelBankControls bank={a.jewelBank} characters={props.characters.map((c) => c.name)} defaultCharacter={props.characters[0]?.name} onBankUpdated={() => router.refresh()} />
          </div>
          <div className="split" style={{ marginTop: 22 }}>
            <div className="panel" style={{ padding: 22 }}>
              <div className="panel-title"><h3>Meus anúncios ativos</h3></div>
              {props.ownListings.length === 0 ? <div className="empty">Você não tem anúncios ativos. Clique em um item da mochila em Meus Personagens, ou use Vender Item no Mercado.</div> : (
                <div className="table-wrap">
                  <table className="rank">
                    <thead><tr><th>#</th><th>Item</th><th>Preço</th><th></th></tr></thead>
                    <tbody>
                      {props.ownListings.map((l) => (
                        <tr key={l.id}>
                          <td>{l.id}</td>
                          <td className={l.excellentCount > 0 ? "it-excellent" : l.isAncient ? "it-ancient" : "char-name"}>{l.excellentCount > 0 ? "Excellent " : ""}{l.itemName}{l.itemLevel > 0 ? " +" + l.itemLevel : ""}</td>
                          <td>{fmt(l.price)} {currencyLabel[l.currency] ?? l.currency}</td>
                          <td><button type="button" className="btn btn-sm market-cancel" onClick={() => void cancel(l.id)}>Cancelar</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="panel" style={{ padding: 22 }}>
              <div className="panel-title"><h3>Entregas pendentes</h3></div>
              {props.deliveries.length === 0 ? <div className="empty">Nenhuma entrega pendente.</div> : (
                <ul className="delivery-list">
                  {props.deliveries.map((d) => (
                    <li key={d.id}><b>{d.itemName}</b><span>{d.reason === "purchase" ? "Compra" : "Cancelamento"} · {new Date(d.createdAt).toLocaleString("pt-BR")}</span></li>
                  ))}
                </ul>
              )}
              <p style={{ color: "var(--muted)" }}>Receba no jogo com <code>/market claim</code>.</p>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "bestiary" ? (
        <AccountBestiary
          characters={props.characters.map((c) => ({ name: c.name, className: c.className }))}
          books={props.bestiaryBooks}
          initialCharacter={props.bestiaryCharacter}
          initialTier={props.bestiaryTier}
          initialQuery={props.bestiaryQuery}
        />
      ) : null}

      {tab === "arvore" ? (
        <AccountPassiveTree catalog={props.passiveCatalog ?? null} trees={props.passiveTrees ?? []} />
      ) : null}

      {tab === "colecao" ? (
        <AccountCollection catalog={props.collectionCatalog ?? null} summary={props.collectionSummary ?? null} />
      ) : null}

      {tab === "security" ? (
        <div className="security-wrap">
          <PasswordForm />
          <div className="panel" style={{ padding: 22 }}>
            <h3 className="block-title" style={{ fontSize: 20 }}>Dados da conta</h3>
            <dl className="char-facts">
              <div><dt>Login</dt><dd>{a.loginName}</dd></div>
              <div><dt>E-mail</dt><dd>{a.email || "—"}</dd></div>
              <div><dt>Cadastro</dt><dd>{a.registrationDate ? new Date(a.registrationDate).toLocaleDateString("pt-BR") : "—"}</dd></div>
              <div><dt>VIP</dt><dd>{a.vipTierName}{a.vipExpiresAt ? " · até " + new Date(a.vipExpiresAt).toLocaleDateString("pt-BR") : ""}</dd></div>
            </dl>
          </div>
        </div>
      ) : null}
    </div>
  );
}
