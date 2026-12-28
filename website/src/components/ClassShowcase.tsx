"use client";

import { useState } from "react";
import Link from "next/link";

type MuClassDef = {
  id: string;
  name: string;
  short: string;
  role: string;
  evolution: string;
  portrait: string;
  accent: string;
  summary: string;
  skills: string[];
  stats: { label: string; value: number }[];
};

const CLASSES: MuClassDef[] = [
  {
    id: "dk",
    name: "Dark Knight",
    short: "DK",
    role: "Corpo a Corpo · Tanque & Burst",
    evolution: "Dark Knight → Blade Knight → Blade Master",
    portrait: "/images/characters/muonline-web-dark-knight.webp",
    accent: "#ef4444",
    summary: "Linha de frente implacável em Lorencia e Castle Siege. Combina altíssima sobrevivência com Combo explosivo em PvP e chefes.",
    skills: ["Twisting Slash", "Death Stab", "Rageful Blow", "Swell Life"],
    stats: [
      { label: "Dano", value: 88 },
      { label: "Defesa", value: 94 },
      { label: "Mobilidade", value: 72 },
      { label: "Utilidade", value: 70 },
    ],
  },
  {
    id: "dw",
    name: "Dark Wizard",
    short: "DW",
    role: "Magia Elemental · AoE & Controle",
    evolution: "Dark Wizard → Soul Master → Grand Master",
    portrait: "/images/characters/muonline-web-dark-wizard.webp",
    accent: "#38bdf8",
    summary: "Mestre do farm em área e do escudo arcano. Limpa spots inteiros com Evil Spirit e protege a party com Soul Barrier.",
    skills: ["Evil Spirit", "Ice Storm", "Teleport", "Soul Barrier"],
    stats: [
      { label: "Dano", value: 92 },
      { label: "Defesa", value: 68 },
      { label: "Mobilidade", value: 90 },
      { label: "Utilidade", value: 86 },
    ],
  },
  {
    id: "elf",
    name: "Fairy Elf",
    short: "ELF",
    role: "Longa Distância · Suporte & DPS",
    evolution: "Fairy Elf → Muse Elf → High Elf",
    portrait: "/images/characters/muonline-web-elf.webp",
    accent: "#22c55e",
    summary: "Versátil tanto em Agilidade para abater chefes à distância quanto em Energia para buffar toda a guilda com ataque e defesa.",
    skills: ["Triple Shot", "Ice Arrow", "Greater Damage", "Heal"],
    stats: [
      { label: "Dano", value: 82 },
      { label: "Defesa", value: 64 },
      { label: "Mobilidade", value: 86 },
      { label: "Utilidade", value: 96 },
    ],
  },
  {
    id: "mg",
    name: "Magic Gladiator",
    short: "MG",
    role: "Híbrido · Espada & Magia",
    evolution: "Magic Gladiator → Duel Master",
    portrait: "/images/characters/muonline-web-magic-gladiator.webp",
    accent: "#a855f7",
    summary: "Ganha 7 pontos por nível e alterna livremente entre builds de Força ou Energia. Progresso acelerado do zero ao endgame.",
    skills: ["Power Slash", "Fire Slash", "Flame Strike", "Gigantic Storm"],
    stats: [
      { label: "Dano", value: 94 },
      { label: "Defesa", value: 70 },
      { label: "Mobilidade", value: 84 },
      { label: "Utilidade", value: 66 },
    ],
  },
  {
    id: "dl",
    name: "Dark Lord",
    short: "DL",
    role: "Liderança · Comando & Montaria",
    evolution: "Dark Lord → Lord Emperor",
    portrait: "/images/characters/muonline-web-dark-lord.webp",
    accent: "#f59e0b",
    summary: "Líder nato de guildas no Castle Siege. Comanda o Dark Horse e o Dark Raven, somando dano massivo com Critical Damage em grupo.",
    skills: ["Fire Burst", "Fire Scream", "Critical Damage", "Summon"],
    stats: [
      { label: "Dano", value: 95 },
      { label: "Defesa", value: 76 },
      { label: "Mobilidade", value: 88 },
      { label: "Utilidade", value: 90 },
    ],
  },
  {
    id: "sum",
    name: "Summoner",
    short: "SUM",
    role: "Arcano Sombrio · Maldições & Dreno",
    evolution: "Summoner → Bloody Summoner → Dimension Master",
    portrait: "/images/characters/muonline-web-summoner.webp",
    accent: "#ec4899",
    summary: "Domina o campo com Damage Reflection, Berserker e drenagem de vida contínua. Mortal em duelos e invasões de chefes.",
    skills: ["Chain Lightning", "Drain Life", "Berserker", "Damage Reflection"],
    stats: [
      { label: "Dano", value: 90 },
      { label: "Defesa", value: 66 },
      { label: "Mobilidade", value: 78 },
      { label: "Utilidade", value: 88 },
    ],
  },
  {
    id: "rf",
    name: "Rage Fighter",
    short: "RF",
    role: "Lutador · Impacto & PvP",
    evolution: "Rage Fighter → Fist Master",
    portrait: "/images/characters/muonline-web-rage-fighter.webp",
    accent: "#f97316",
    summary: "Especialista em explosão de dano físico e Vitalidade. Ignora defesas inimigas e pune qualquer alvo que cruzar seu alcance.",
    skills: ["Dark Side", "Dragon Roar", "Chain Drive", "Ignore Defense"],
    stats: [
      { label: "Dano", value: 96 },
      { label: "Defesa", value: 82 },
      { label: "Mobilidade", value: 85 },
      { label: "Utilidade", value: 68 },
    ],
  },
];

export function ClassShowcase() {
  const [activeId, setActiveId] = useState<string>("dk");
  const cur = CLASSES.find((c) => c.id === activeId) ?? CLASSES[0];

  return (
    <section className="classes-band" aria-label="Classes jogáveis">
      <div className="container">
        <div className="section-head">
          <div>
            <h2>7 Classes Clássicas de Season 6</h2>
            <p className="section-sub">Escolha seu estilo de combate — todas balanceadas para PvM, Bestiário e Castle Siege.</p>
          </div>
          <Link href="/register" className="btn btn-glass btn-sm">Criar personagem</Link>
        </div>

        <div className="class-tabs" role="tablist" aria-label="Selecionar classe">
          {CLASSES.map((c) => {
            const on = c.id === cur.id;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={on}
                className={"class-tab" + (on ? " active" : "")}
                style={on ? ({ "--cls-accent": c.accent } as React.CSSProperties) : undefined}
                onClick={() => setActiveId(c.id)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.portrait} alt="" width={28} height={28} />
                <span>{c.name}</span>
              </button>
            );
          })}
        </div>

        <div
          className="class-stage"
          style={{ "--cls-accent": cur.accent } as React.CSSProperties}
          role="tabpanel"
        >
          <div className="class-visual">
            <div className="class-aura" aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={cur.id} src={cur.portrait} alt={cur.name} className="class-portrait" />
          </div>

          <div className="class-info">
            <div className="class-role-row">
              <span className="class-badge">{cur.short}</span>
              <span className="class-role">{cur.role}</span>
            </div>
            <h3>{cur.name}</h3>
            <p className="class-evo">{cur.evolution}</p>
            <p className="class-summary">{cur.summary}</p>

            <div className="class-stats">
              {cur.stats.map((st) => (
                <div key={st.label} className="class-stat">
                  <div className="class-stat-top">
                    <span>{st.label}</span>
                    <b>{st.value}</b>
                  </div>
                  <div className="class-stat-track">
                    <span style={{ width: st.value + "%" }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="class-skills">
              {cur.skills.map((sk) => (
                <span key={sk} className="skill-pill">{sk}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
