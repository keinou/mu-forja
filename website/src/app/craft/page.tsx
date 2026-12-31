import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { CraftShowcase } from "@/components/CraftShowcase";
import { MuItemSprite } from "@/components/MuItem";

export const metadata: Metadata = { title: `Sistema de Craft — ${site.name}` };

const pillars = [
  { group: 12, number: 15, title: "Receitas próprias", text: "Cada receita define materiais, custo, chance de sucesso e o resultado — configurável no servidor." },
  { group: 14, number: 16, title: "Novas opções", text: "Essências e joias que adicionam atributos a armas, sets, asas e acessórios." },
  { group: 14, number: 13, title: "Evolução de itens", text: "Evolua equipamentos existentes em versões superiores sem perder o progresso de levels e opções." },
  { group: 14, number: 14, title: "Risco controlado", text: "Proteções e materiais raros para reduzir a chance de falha nas combinações mais ambiciosas." },
  { group: 14, number: 22, title: "Visual exclusivo", text: "Efeitos e aparências que mostram a todos o que você forjou." },
  { group: 14, number: 31, title: "Economia viva", text: "Materiais negociáveis entre jogadores no Mercado, dando valor ao farm e ao comércio." },
];

export default function CraftPage() {
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <h1>Sistema de Craft</h1>
          <p>Criação e modificação de equipamentos em torno das joias e receitas do {site.name}.</p>
        </div>
      </section>
      <section className="container">
        <CraftShowcase full />
      </section>
      <section className="section">
        <div className="container">
          <div className="section-head">
            <h2 className="section-title">Pilares da Forja</h2>
            <p className="section-sub">Os itens abaixo mostram a direção do sistema. As mecânicas são liberadas de forma gradual.</p>
          </div>
          <div className="grid-3">
            {pillars.map((p) => (
              <div className="panel feature" key={p.title}>
                <div className="feature-icon">
                  <MuItemSprite group={p.group} number={p.number} alt="" />
                </div>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
          <div className="panel panel-ornate" style={{ marginTop: 36, padding: "32px 28px", textAlign: "center" }}>
            <p style={{ color: "var(--muted)", marginTop: 0 }}>Consulte onde farmar cada joia na Lista de Drops ou crie sua conta para começar.</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              <Link href="/docs/drops" className="btn btn-accent">Abrir Lista de Drops</Link>
              <Link href="/register" className="btn btn-ghost">Criar Conta</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
