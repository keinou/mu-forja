"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function PetEquipButton({ character, monsterNumber, equipped }: { character: string; monsterNumber: number; equipped: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function toggle() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/pets/equip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ character, monsterNumber: equipped ? null : monsterNumber }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) setMsg(data.message ?? "Falhou");
      router.refresh();
    } catch {
      setMsg("Falhou");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="pet-action">
      <button type="button" className={"btn btn-sm " + (equipped ? "btn-ghost" : "btn-gold")} disabled={busy} onClick={() => void toggle()}>
        {busy ? "..." : equipped ? "Desequipar" : "Equipar"}
      </button>
      {msg ? <small className="market-error">{msg}</small> : null}
    </span>
  );
}
