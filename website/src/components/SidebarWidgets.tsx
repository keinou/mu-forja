"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { site } from "@/config/site";
import { useServerStatus } from "./StatusPill";
import { WebClientLink } from "./WebClientLink";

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

const eventIcon: Record<string, string> = { bc: "🏰", ds: "😈", cc: "☠", gi: "🐉" };

export function SidebarEvents() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="side-panel panel panel-ornate">
      <div className="side-head">
        <span className="side-icon" aria-hidden="true">⏳</span>
        <h3>Próximos Eventos</h3>
      </div>
      <ul className="event-list">
        {site.events.map((ev) => {
          const target = now ? nextEvent(now, ev.intervalMinutes, ev.offsetMinutes) : null;
          return (
            <li key={ev.id} className="event-row" title={site.eventScheduleNote}>
              <span className="event-ico" aria-hidden="true">{eventIcon[ev.id] ?? "◆"}</span>
              <span className="event-name">
                {ev.name}
                <small>{target ? "às " + target.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—"}</small>
              </span>
              <span className="event-timer">{now && target ? fmt(target.getTime() - now.getTime()) : "--:--:--"}</span>
            </li>
          );
        })}
      </ul>
      <p className="side-note">Horário de Brasília · cada evento a cada 2 horas.</p>
    </div>
  );
}

type Counts = { accounts: number; characters: number; guilds: number };

export function SidebarStatus({ counts }: { counts: Counts | null }) {
  const status = useServerStatus();
  return (
    <div className="side-panel panel panel-ornate">
      <div className="side-head">
        <span className="side-icon" aria-hidden="true">📡</span>
        <h3>Status do Servidor</h3>
      </div>
      <ul className="status-list">
        <li>
          <span>Servidor</span>
          <b className="status-inline">
            <span className={"dot " + (status == null ? "" : status.online ? "on" : "off")} />
            {status == null ? "..." : status.online ? "Online" : "Offline"}
          </b>
        </li>
        <li><span>Jogadores online</span><b>{status == null ? "—" : status.players}</b></li>
        <li><span>Contas criadas</span><b>{counts ? counts.accounts : "—"}</b></li>
        <li><span>Personagens</span><b>{counts ? counts.characters : "—"}</b></li>
        <li><span>Guilds</span><b>{counts ? counts.guilds : "—"}</b></li>
      </ul>
    </div>
  );
}

export function SidebarQuick() {
  return (
    <div className="side-panel panel panel-ornate">
      <div className="side-head">
        <span className="side-icon" aria-hidden="true">⚡</span>
        <h3>Acesso Rápido</h3>
      </div>
      <div className="quick-links">
        <WebClientLink className="quick-link"><span aria-hidden="true">◈</span><span>Jogar no Navegador<small>Sem instalar nada</small></span></WebClientLink>
        <Link href="/downloads" className="quick-link"><span aria-hidden="true">⬇</span><span>Baixar Client PC<small>MuMain 60+ FPS</small></span></Link>
        <Link href="/downloads#comandos" className="quick-link"><span aria-hidden="true">⌨</span><span>Guia de Comandos<small>/reset, /market, /pet...</small></span></Link>
        <Link href="/market" className="quick-link"><span aria-hidden="true">⚖</span><span>Mercado<small>Compre e venda itens</small></span></Link>
      </div>
    </div>
  );
}
