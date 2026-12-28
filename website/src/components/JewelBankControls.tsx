"use client";

import { useState } from "react";
import type { Bank } from "@/components/JewelBankChips";

type CurrencyKey = keyof Bank;

const ROWS: { key: CurrencyKey; label: string; cls: string; isZen?: boolean }[] = [
  { key: "bless", label: "Bless", cls: "j-bless" },
  { key: "soul", label: "Soul", cls: "j-soul" },
  { key: "chaos", label: "Chaos", cls: "j-chaos" },
  { key: "life", label: "Life", cls: "j-life" },
  { key: "creation", label: "Creation", cls: "j-creation" },
  { key: "zen", label: "Zen", cls: "j-zen", isZen: true },
];

export function JewelBankControls(props: {
  bank: Bank;
  characters: string[];
  defaultCharacter?: string;
  onBankUpdated?: (bank: Bank) => void;
}) {
  const [selectedChar, setSelectedChar] = useState(props.defaultCharacter || props.characters[0] || "");
  const [bank, setBank] = useState<Bank>(props.bank);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const activeChar = selectedChar || props.defaultCharacter || props.characters[0] || "";
  const liveBank = props.onBankUpdated ? props.bank : bank;

  async function move(action: "deposit" | "withdraw", currency: CurrencyKey, amount: number | "all") {
    if (!activeChar) {
      setMsg({ ok: false, text: "Crie um personagem antes de movimentar o Banco de Joias." });
      return;
    }
    const key = `${action}-${currency}-${amount}`;
    setBusy(key);
    setMsg(null);
    try {
      const res = await fetch("/api/market/jbank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ characterName: activeChar, action, currency, amount }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; bank?: Bank };
      if (res.ok && data.bank) {
        setBank(data.bank);
        props.onBankUpdated?.(data.bank);
        setMsg({ ok: true, text: data.message ?? "Operação concluída." });
      } else {
        setMsg({ ok: false, text: data.message ?? "Não foi possível movimentar o banco agora." });
      }
    } catch {
      setMsg({ ok: false, text: "Erro de conexão ao movimentar o Banco de Joias." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="jbank-ui">
      <div className="jbank-ui-head">
        <span className="jbank-ui-hint">Clique para depositar ou sacar direto entre a mochila (char offline) e o Banco de Joias:</span>
        {props.characters.length > 1 ? (
          <label className="jbank-char-pick">
            <span>Personagem</span>
            <select value={activeChar} onChange={(e) => setSelectedChar(e.target.value)}>
              {props.characters.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
        ) : activeChar ? (
          <span className="jbank-char-tag">Personagem: <b>{activeChar}</b></span>
        ) : null}
      </div>

      <div className="jbank-rows">
        {ROWS.map((r) => (
          <div key={r.key} className={"jbank-row " + r.cls}>
            <div className="jbank-row-info">
              <i aria-hidden="true" />
              <span>{r.label}</span>
              <b>{Number(liveBank[r.key] ?? 0).toLocaleString("pt-BR")}</b>
            </div>
            <div className="jbank-row-btns">
              {r.isZen ? (
                <>
                  <button type="button" className="btn btn-sm jbank-btn dep" disabled={busy !== null} onClick={() => void move("deposit", "zen", 1_000_000)}>+1M</button>
                  <button type="button" className="btn btn-sm jbank-btn wdr" disabled={busy !== null} onClick={() => void move("withdraw", "zen", 1_000_000)}>-1M</button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-sm jbank-btn dep" disabled={busy !== null} onClick={() => void move("deposit", r.key, 1)}>+1</button>
                  <button type="button" className="btn btn-sm jbank-btn dep" disabled={busy !== null} onClick={() => void move("deposit", r.key, "all")}>Tudo</button>
                  <button type="button" className="btn btn-sm jbank-btn wdr" disabled={busy !== null} onClick={() => void move("withdraw", r.key, 1)}>-1</button>
                  <button type="button" className="btn btn-sm jbank-btn wdr" disabled={busy !== null} onClick={() => void move("withdraw", r.key, 5)}>-5</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {msg ? (
        <p className={msg.ok ? "jbank-msg ok" : "jbank-msg err"}>{msg.text}</p>
      ) : null}
    </div>
  );
}
