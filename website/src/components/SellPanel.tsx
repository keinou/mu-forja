"use client";

import { useState } from "react";
import { itemRarityClass, MuItemSprite, itemTone, type MuItem } from "@/components/MuItem";

export type SellableItem = MuItem & { id?: string; slot: number; slotLabel?: string };

export const CURRENCIES: { key: string; label: string; group: number; number: number }[] = [
  { key: "zen", label: "Zen", group: 14, number: 15 },
  { key: "bless", label: "Bless", group: 14, number: 13 },
  { key: "soul", label: "Soul", group: 14, number: 14 },
  { key: "chaos", label: "Chaos", group: 12, number: 15 },
  { key: "life", label: "Life", group: 14, number: 16 },
  { key: "creation", label: "Creation", group: 14, number: 22 },
];

export const currencyLabel: Record<string, string> = Object.fromEntries(CURRENCIES.map((c) => [c.key, c.label]));

const fmt = (n: number) => n.toLocaleString("pt-BR");

/** Painel "Anunciar no Mercado": item escolhido na mochila, moeda, preço e 1 clique em Anunciar. */
export function SellPanel({
  item,
  characterName,
  onListed,
  onClear,
}: {
  item: SellableItem | null;
  characterName: string;
  onListed: (message: string, itemId: string) => void;
  onClear?: () => void;
}) {
  const [currency, setCurrency] = useState("zen");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!item) {
    return (
      <aside className="sell-panel sell-empty" aria-live="polite">
        <div className="sell-empty-icon" aria-hidden="true">
          <MuItemSprite group={14} number={13} alt="" />
        </div>
        <h3>Anunciar no Mercado</h3>
        <p>Clique em qualquer item da mochila ao lado para definir o preço em Zen ou Joias e anunciar em 1 clique.</p>
        <div className="sell-empty-steps">
          <span><b>1.</b> Selecione um item na grade 8×8</span>
          <span><b>2.</b> Escolha Zen, Bless, Soul, Chaos, Life ou Creation</span>
          <span><b>3.</b> Confirme com o personagem offline</span>
        </div>
      </aside>
    );
  }

  const priceNumber = Number(price.replace(/\./g, "").replace(",", "."));
  const validPrice = Number.isSafeInteger(priceNumber) && priceNumber > 0;
  const bagSlot = item.slot - 11;
  const prefix = item.ancient ? "Ancient " : (item.excellentCount ?? 0) > 0 ? "Excellent " : "";

  async function submit() {
    if (!item?.id || !validPrice || busy) {
      if (!validPrice) setError("Informe um preço inteiro maior que zero.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/market/sell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ characterName, itemId: item.id, currency, price: priceNumber }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (res.ok && data.ok !== false) {
        setPrice("");
        onListed(data.message ?? "Item anunciado.", item.id);
      } else {
        setError(data.message ?? "Não foi possível anunciar o item.");
      }
    } catch {
      setError("Sem resposta do servidor. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="sell-panel" aria-label="Anunciar no Mercado">
      <div className="sell-head">
        <h3>Anunciar no Mercado</h3>
        {onClear ? (
          <button type="button" className="sell-clear" onClick={onClear} aria-label="Desmarcar item">×</button>
        ) : null}
      </div>
      <div className="sell-item">
        <span className={"sell-sprite " + itemRarityClass(item)}>
          <MuItemSprite group={item.group} number={item.number} level={item.level} alt={item.name} />
        </span>
        <div>
          <strong className={itemTone(item)}>
            {prefix}{item.name}{item.level > 0 ? " +" + item.level : ""}
          </strong>
          <small>{characterName} · slot {bagSlot >= 1 && bagSlot <= 64 ? bagSlot : item.slot}</small>
        </div>
      </div>
      <ul className="sell-lines">
        {item.skill ? <li className="mu-skill">Skill</li> : null}
        {item.luck ? <li className="mu-blue">Luck</li> : null}
        {(item.optionLevel ?? 0) > 0 ? <li className="mu-blue">Opção adicional +{(item.optionLevel ?? 0) * 4}</li> : null}
        {(item.lines ?? []).map((l, i) => (
          <li key={i} className={l.kind === "excellent" ? "mu-exc" : l.kind === "ancient" ? "mu-ancient" : l.kind === "socket" ? "mu-socket" : "mu-blue"}>{l.text}</li>
        ))}
        {typeof item.durability === "number" ? (
          <li>Durabilidade [{Math.round(item.durability)}{item.maxDurability ? "/" + Math.round(item.maxDurability) : ""}]</li>
        ) : null}
      </ul>

      <fieldset className="sell-currency">
        <legend>Moeda</legend>
        <div className="sell-currency-grid">
          {CURRENCIES.map((c) => (
            <label key={c.key} className={currency === c.key ? "on" : ""}>
              <input type="radio" name={"cur-" + characterName} value={c.key} checked={currency === c.key} onChange={() => setCurrency(c.key)} />
              {c.key === "zen" ? <span className="sell-zen" aria-hidden="true">Z</span> : <MuItemSprite group={c.group} number={c.number} alt="" />}
              <span>{c.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="field sell-price">
        <span>Preço em {currencyLabel[currency]}</span>
        <input
          type="text"
          inputMode="numeric"
          value={price}
          placeholder="0"
          onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />
      </label>
      {validPrice ? <p className="sell-preview">Anúncio por <b>{fmt(priceNumber)} {currencyLabel[currency]}</b></p> : null}
      {error ? <p className="sell-error" role="alert">{error}</p> : null}
      <button type="button" className="btn btn-ember sell-submit" disabled={busy || !validPrice} onClick={() => void submit()}>
        {busy ? "Anunciando…" : "Anunciar item"}
      </button>
      <p className="sell-note">Custódia anti-dupe com {characterName} offline. Para resgatar depois, use <code>/market claim</code> no jogo.</p>
    </aside>
  );
}
