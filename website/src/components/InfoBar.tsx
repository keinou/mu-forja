"use client";

import { useEffect, useState } from "react";
import { site } from "@/config/site";
import { useServerStatus } from "./StatusPill";
import { Corners } from "./Corners";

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

export function InfoBar() {
  const status = useServerStatus();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="container info-bar">
      <div className="panel panel-ornate info-grid">
        <Corners />
        <div className="info-cell">
          <span className="info-label">Servidor</span>
          <span className="info-value" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className={`dot ${status == null ? "" : status.online ? "on" : "off"}`} />
            {status == null ? "..." : status.online ? "Online" : "Offline"}
          </span>
        </div>
        <div className="info-cell">
          <span className="info-label">Jogadores online</span>
          <span className="info-value">{status == null ? "—" : status.players}</span>
        </div>
        <div className="info-cell">
          <span className="info-label">Versão</span>
          <span className="info-value" style={{ fontSize: 19 }}>{site.season}</span>
        </div>
        <div className="info-cell">
          <span className="info-label">Desempenho</span>
          <span className="info-value">60+ <small>FPS</small></span>
        </div>
        {site.events.map((ev) => {
          const target = now ? nextEvent(now, ev.intervalMinutes, ev.offsetMinutes) : null;
          return (
            <div className="info-cell info-event" key={ev.id} title={site.eventScheduleNote}>
              <span className="info-label">{ev.name}</span>
              <span className="info-value">{now && target ? fmt(target.getTime() - now.getTime()) : "--:--:--"}</span>
              <small style={{ color: "var(--dim)", fontSize: 12 }}>
                {target ? `começa às ${target.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "próximo evento"}
              </small>
            </div>
          );
        })}
      </div>
    </div>
  );
}
