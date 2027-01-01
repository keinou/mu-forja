"use client";

import { useState } from "react";
import Link from "next/link";
import { MuItemSprite } from "./MuItem";
import { AnimatedCounter } from "./AnimatedCounter";

interface JewelSpec {
  id: string;
  slug: string;
  name: string;
  group: number;
  number: number;
  range: string;
  rate: string;
  source: string;
  summary: string;
  glow: string;
}

const JEWELS: JewelSpec[] = [
  {
    id: "bless",
    slug: "jewel-of-bless",
    name: "Jewel of Bless",
    group: 14,
    number: 13,
    range: "+0 → +6",
    rate: "80% base",
    source: "Drop global · 100% na Cripta T1–T5",
    summary: "Base da economia e do aprimoramento inicial de armas, armaduras e asas sem risco de destruir o equipamento.",
    glow: "rgba(167, 139, 250, 0.34)",
  },
  {
    id: "soul",
    slug: "jewel-of-soul",
    name: "Jewel of Soul",
    group: 14,
    number: 14,
    range: "+6 → +9",
    rate: "Com bônus de Luck",
    source: "Drop global · 100% na Cripta T2–T5",
    summary: "Leva equipamentos até +9 e desperta o brilho característico do set; itens com Luck aumentam a chance de sucesso.",
    glow: "rgba(244, 114, 182, 0.32)",
  },
  {
    id: "chaos",
    slug: "jewel-of-chaos",
    name: "Jewel of Chaos",
    group: 12,
    number: 15,
    range: "+10 → +15 & Asas",
    rate: "Chaos Machine",
    source: "100% no Blood Castle 1–8 · Cripta T1–T5",
    summary: "Catalisador obrigatório na Chaos Machine de Noria para combinações +10 a +15, asas e convites de eventos.",
    glow: "rgba(245, 184, 72, 0.36)",
  },
  {
    id: "life",
    slug: "jewel-of-life",
    name: "Jewel of Life",
    group: 14,
    number: 16,
    range: "Add +4 → +16",
    rate: "Opção adicional",
    source: "Mapas médios/altos · Cripta T1–T5",
    summary: "Adiciona dano, defesa adicional ou recuperação de HP diretamente no equipamento forjado.",
    glow: "rgba(251, 146, 60, 0.34)",
  },
  {
    id: "creation",
    slug: "jewel-of-creation",
    name: "Jewel of Creation",
    group: 14,
    number: 22,
    range: "Frutas & Respec",
    rate: "Combinação especial",
    source: "Mapas altos · Jackpot da Cripta",
    summary: "Usada na forja de Frutas de atributo, receitas avançadas e respec completo da Árvore Passiva.",
    glow: "rgba(232, 121, 249, 0.3)",
  },
];

const QUICK_DROPS = [
  { label: "Jewel of Bless", href: "/docs/drops?item=jewel-of-bless", group: 14, number: 13 },
  { label: "Jewel of Soul", href: "/docs/drops?item=jewel-of-soul", group: 14, number: 14 },
  { label: "Jewel of Chaos", href: "/docs/drops?item=jewel-of-chaos", group: 12, number: 15 },
  { label: "Loch's Feather", href: "/docs/drops?item=lochs-feather", group: 13, number: 14 },
];

const QUICK_MOBS = [
  { label: "Bull Fighter", href: "/docs/drops?mob=bull-fighter" },
  { label: "Golden Dragon", href: "/docs/drops?mob=golden-dragon" },
  { label: "Kundun", href: "/docs/drops?mob=kundun" },
  { label: "Lich", href: "/docs/drops?mob=lich" },
];

export function ForgeBench() {
  const [selectedId, setSelectedId] = useState<string>("bless");
  const cur = JEWELS.find((j) => j.id === selectedId) ?? JEWELS[0];

  return (
    <section className="forge-band" aria-label="Bigorna de joias e consulta de drops">
      <div className="container">
        <div className="band-header">
          <div>
            <h2>Bigorna &amp; Tabela de Drops</h2>
            <p className="band-sub">
              Inspecione as joias reais do servidor e encontre em qual mapa cada item cai —{" "}
              <strong className="gold-inline"><AnimatedCounter value={352} /></strong> monstros e{" "}
              <strong className="gold-inline"><AnimatedCounter value={537} /></strong> itens indexados direto do banco.
            </p>
          </div>
          <Link href="/docs/drops" className="world-link">Abrir Lista de Drops →</Link>
        </div>

        <div className="forge-grid">
          <div className="forge-anvil etched-panel">
            <span className="corner-rivet tl" aria-hidden="true" />
            <span className="corner-rivet tr" aria-hidden="true" />

            <div className="forge-tabs" role="tablist" aria-label="Joias do servidor">
              {JEWELS.map((j) => {
                const active = j.id === cur.id;
                return (
                  <button
                    key={j.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={"forge-tab " + (active ? "active" : "")}
                    onClick={() => setSelectedId(j.id)}
                  >
                    <span className="forge-tab-sprite">
                      <MuItemSprite group={j.group} number={j.number} alt={j.name} />
                    </span>
                    <span className="forge-tab-name">{j.name.replace("Jewel of ", "")}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="forge-detail"
              role="tabpanel"
              style={{ "--jewel-glow": cur.glow } as React.CSSProperties}
            >
              <div className="forge-pedestal">
                <div className="forge-pedestal-ring" aria-hidden="true" />
                <div className="forge-pedestal-sprite">
                  <MuItemSprite group={cur.group} number={cur.number} alt={cur.name} />
                </div>
              </div>
              <div className="forge-detail-body">
                <div className="forge-detail-head">
                  <h3>{cur.name}</h3>
                  <span className="forge-range">{cur.range}</span>
                </div>
                <p>{cur.summary}</p>
                <dl className="forge-specs">
                  <div>
                    <dt>Regra no servidor</dt>
                    <dd>{cur.rate}</dd>
                  </div>
                  <div>
                    <dt>Onde conseguir</dt>
                    <dd>{cur.source}</dd>
                  </div>
                </dl>
                <div className="forge-detail-actions">
                  <Link href={"/docs/drops?item=" + cur.slug} className="btn btn-accent btn-sm">
                    Ver quem dropa {cur.name.replace("Jewel of ", "")}
                  </Link>
                  <Link href="/craft" className="btn btn-ghost btn-sm">
                    Sistema de Craft
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="forge-side-stack">
            <div className="forge-lookup etched-panel">
              <div className="forge-lookup-block">
                <h3>Busca Direta de Drops</h3>
                <p className="forge-lookup-sub">Abra a lista de monstros ordenados pela maior chance real de drop.</p>
                <div className="forge-quick-items">
                  {QUICK_DROPS.map((item) => (
                    <Link key={item.label} href={item.href} className="forge-quick-item">
                      <span className="forge-quick-sprite">
                        <MuItemSprite group={item.group} number={item.number} alt="" />
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="forge-lookup-block">
                <h3>Chefes &amp; Spots Clássicos</h3>
                <div className="forge-quick-mobs">
                  {QUICK_MOBS.map((m) => (
                    <Link key={m.label} href={m.href} className="forge-mob-link">
                      {m.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            <div className="passive-spotlight etched-panel">
              <div className="passive-spotlight-body">
                <h3>Árvore Passiva da Forja</h3>
                <p>
                  <strong className="gold-inline"><AnimatedCounter value={308} /></strong> nós,{" "}
                  <strong className="gold-inline">14</strong> Keystones com tradeoffs reais e até{" "}
                  <strong className="gold-inline">127</strong> pontos conquistados jogando.
                </p>
                <div className="passive-spotlight-actions">
                  <Link href="/docs/arvore-passiva" className="btn btn-ghost btn-sm">Explorar Árvore</Link>
                  <Link href="/account?tab=arvore" className="world-link">Minha Build →</Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
