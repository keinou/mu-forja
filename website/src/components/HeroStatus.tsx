"use client";

import Link from "next/link";
import { useAuth } from "./AuthProvider";
import { useServerStatus } from "./StatusPill";

const CAPACITY = 500;

export function HeroStatus({ initialOnline, initialPlayers }: { initialOnline: boolean; initialPlayers: number }) {
  const live = useServerStatus();
  const { account } = useAuth();
  const online = live ? live.online : initialOnline;
  const players = live ? live.players : initialPlayers;
  const pct = Math.max(0, Math.min(100, (players / CAPACITY) * 100));

  return (
    <aside className="status-card" aria-label="Status do servidor">
      <div className="status-card-top">
        <div>
          <div className="status-card-name">MU FORJA Season 6 Medium</div>
        </div>
        <span className={"status-badge " + (online ? "on" : "off")}><i className="status-pulse" aria-hidden="true" />{online ? "Online" : "Offline"}</span>
      </div>
      <div className="status-card-count">{players}</div>
      <div className="status-card-caption">personagens online</div>
      <div className="status-card-of">de {CAPACITY}</div>
      <div className="status-bar" aria-hidden="true"><i style={{ width: pct + "%" }} /></div>
      <Link href={account ? "/account" : "/login"} className="status-card-link">
        {account ? "Abrir minha conta →" : "Entrar na conta →"}
      </Link>
    </aside>
  );
}
