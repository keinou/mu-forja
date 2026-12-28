import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { CraftShowcase } from "@/components/CraftShowcase";
import { Corners } from "@/components/Corners";

export const metadata: Metadata = { title: `Sistema de Craft — ${site.name}` };

const pillars = [
  { icon: "🜂", title: "Receitas próprias", text: "Cada receita define materiais, custo, chance de sucesso e o resultado — configurável no servidor." },
  { icon: "💎", title: "Novas opções", text: "Essências e runas que adicionam atributos inéditos a armas, sets, asas e acessórios." },
  { icon: "✦", title: "Evolução de itens", text: "Evolua itens existentes em versões superiores sem perder o progresso de levels e opções." },
  { icon: "🛡", title: "Risco controlado", text: "Proteções e materiais raros para reduzir a chance de falha nas modificações mais ambiciosas." },
  { icon: "◈", title: "Visual exclusivo", text: "Efeitos e aparências que mostram a todos o que você forjou." },
  { icon: "⚖", title: "Economia viva", text: "Materiais negociáveis entre jogadores, dando valor ao farm e ao comércio." },
];

export default function CraftPage() {
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">A identidade de {site.name}</span>
          <h1>Sistema de Craft</h1>
          <p>Uma visão do sistema de criação e modificação de itens que estamos construindo.</p>
        </div>
      </section>
      <section className="container">
        <CraftShowcase full />
      </section>
      <section className="section">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Pilares</span>
            <h2 className="section-title">O que vem por aí</h2>
            <p className="section-sub">Os itens abaixo mostram a direção do sistema. As mecânicas serão liberadas aos poucos.</p>
          </div>
          <div className="grid-3">
            {pillars.map((p) => (
              <div className="panel feature" key={p.title}>
                <div className="feature-icon">{p.icon}</div>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
          <div className="panel panel-ornate" style={{ marginTop: 40, padding: "36px 30px", textAlign: "center" }}>
            <Corners />
            <p style={{ color: "var(--muted)", marginTop: 0 }}>Os itens exibidos são ilustrativos. Crie sua conta e acompanhe as novidades.</p>
            <Link href="/register" className="btn btn-gold">Criar Conta</Link>
          </div>
        </div>
      </section>
    </>
  );
}
