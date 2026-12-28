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

export function EventsStrip() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="events-strip" aria-label="Próximos eventos">
      <div className="container events-row">
        <div className="events-title">
          <strong>Próximos eventos</strong>
        </div>
        {site.events.map((ev) => {
          const target = now ? nextEvent(now, ev.intervalMinutes, ev.offsetMinutes) : null;
          return (
            <div key={ev.id} className="event-cell" title={site.eventScheduleNote}>
              <span className="event-name">{ev.name}</span>
              <span className="event-when">{target ? "às " + target.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
              <span className="event-timer">{now && target ? fmt(target.getTime() - now.getTime()) : "--:--:--"}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
