"use client";

import { useEffect, useState } from "react";
import { site } from "@/config/site";

function nextEvent(now: Date, intervalMinutes: number, offsetMinutes: number) {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const mins = (now.getTime() - midnight.getTime()) / 60000;
  let next = offsetMinutes;
  while (next <= mins) next += intervalMinutes;
  return new Date(midnight.getTime() + next * 60000);
}

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":");
}

export function LiveWorldStrip({ initialOnline, initialPlayers }: { initialOnline: boolean; initialPlayers: number }) {
  const [now, setNow] = useState<Date | null>(null);
  const [online, setOnline] = useState(initialOnline);
  const [players, setPlayers] = useState(initialPlayers);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { online?: boolean; players?: number };
        if (typeof data.online === "boolean") setOnline(data.online);
        if (typeof data.players === "number") setPlayers(data.players);
      } catch {
        /* keep last known */
      }
    };
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="hero-hud-wrap" aria-label="Estado do servidor e eventos">
      <div className="container">
        <div className="hero-hud">
          <div className="hud-status">
            <span className={"live-dot " + (online ? "on" : "off")} aria-hidden="true" />
            <div className="hud-status-text">
              <strong>{online ? "Online" : "Offline"}</strong>
              <span>{players} {players === 1 ? "jogador" : "jogadores"}</span>
            </div>
            <div className="hud-rates">
              <span>EXP {site.rates.experience}</span>
              <span>Master {site.rates.masterExperience}</span>
              <span>Zen {site.rates.zen}</span>
            </div>
          </div>

          <div className="hud-events">
            {site.events.map((ev) => {
              const target = now ? nextEvent(now, ev.intervalMinutes, ev.offsetMinutes) : null;
              return (
                <div key={ev.id} className="hud-ev" title={site.eventScheduleNote}>
                  <small>{ev.name}</small>
                  <b>{now && target ? fmt(target.getTime() - now.getTime()) : "--:--:--"}</b>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
