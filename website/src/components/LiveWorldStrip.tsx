"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { site } from "@/config/site";
import { AnimatedCounter } from "./AnimatedCounter";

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

export function LiveWorldStrip({
  initialOnline,
  initialPlayers,
}: {
  initialOnline: boolean;
  initialPlayers: number;
}) {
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

  const eventsWithDelta = site.events.map((ev) => {
    const target = now ? nextEvent(now, ev.intervalMinutes, ev.offsetMinutes) : null;
    const ms = now && target ? target.getTime() - now.getTime() : Number.POSITIVE_INFINITY;
    return { ev, target, ms };
  });
  const soonestId = eventsWithDelta.reduce(
    (best, cur) => (cur.ms < best.ms ? cur : best),
    eventsWithDelta[0]
  )?.ev.id;

  return (
    <aside className="dispatch etched-panel" aria-label="Estado do servidor e agenda de eventos">
      <span className="corner-rivet tl" aria-hidden="true" />
      <span className="corner-rivet tr" aria-hidden="true" />
      <span className="corner-rivet bl" aria-hidden="true" />
      <span className="corner-rivet br" aria-hidden="true" />

      <div className="dispatch-head">
        <div className="dispatch-status">
          <span className={"live-dot " + (online ? "on" : "off")} aria-hidden="true" />
          <div>
            <strong>{online ? "Servidor Online" : "Servidor Offline"}</strong>
            <span>
              <b className="dispatch-count">
                <AnimatedCounter value={players} />
              </b>{" "}
              {players === 1 ? "aventureiro em Lorencia" : "aventureiros em Lorencia"}
            </span>
          </div>
        </div>
        <span className="dispatch-tag">{site.season}</span>
      </div>

      <div className="dispatch-events">
        {eventsWithDelta.map(({ ev, target, ms }) => {
          const isNext = now !== null && ev.id === soonestId;
          return (
            <div
              key={ev.id}
              className={"dispatch-ev " + (isNext ? "is-next" : "")}
              title={site.eventScheduleNote}
            >
              <div className="dispatch-ev-top">
                <span className="dispatch-ev-name">{ev.name}</span>
                <span className="dispatch-ev-at">
                  {isNext
                    ? "PRÓXIMO"
                    : target
                      ? target.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                      : "--:--"}
                </span>
              </div>
              <b className="dispatch-ev-timer">
                {now && target ? fmt(ms) : "--:--:--"}
              </b>
            </div>
          );
        })}
      </div>

      <div className="dispatch-rates">
        <div>
          <small>Experiência</small>
          <b>{site.rates.experience}</b>
        </div>
        <div>
          <small>Master EXP</small>
          <b>{site.rates.masterExperience}</b>
        </div>
        <div>
          <small>Zen · Drop</small>
          <b>{site.rates.zen} · {site.rates.drop}</b>
        </div>
      </div>

      <div className="dispatch-foot">
        <span>Zero Pay-to-Win · 60+ FPS</span>
        <Link href="/docs/drops">Tabela de Drops →</Link>
      </div>
    </aside>
  );
}
