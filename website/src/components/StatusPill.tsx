"use client";

import { useEffect, useState } from "react";

type Status = { online: boolean; players: number };

export function useServerStatus(intervalMs = 20000) {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        const data = await res.json();
        if (alive) setStatus({ online: !!data.online, players: Number(data.players) || 0 });
      } catch {
        if (alive) setStatus({ online: false, players: 0 });
      }
    };
    load();
    const t = setInterval(load, intervalMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [intervalMs]);
  return status;
}

export function StatusPill() {
  const status = useServerStatus();
  const cls = status == null ? "" : status.online ? "on" : "off";
  return (
    <span className="status-pill" title="Status do servidor">
      <span className={`dot ${cls}`} />
      <strong>{status == null ? "Verificando" : status.online ? "Online" : "Offline"}</strong>
      {status?.online && (
        <span className="hide-sm">
          · {status.players} {status.players === 1 ? "jogador" : "jogadores"}
        </span>
      )}
    </span>
  );
}
