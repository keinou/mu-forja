import type { Metadata } from "next";
import { ForgeEmbers } from "@/components/ForgeEmbers";
import Link from "next/link";
import { site } from "@/config/site";
import { getSession } from "@/lib/auth";
import { VipStore } from "@/components/VipStore";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `VIP — ${site.name}` };

const plans = [
  {
    tier: 0,
    name: "Free",
    tag: "Padrão",
    perks: [
      "EXP dinâmica da faixa de resets (200x → 80x)",
      "Custo normal de Zen no /reset",
      "1 baú da conta (Baú 1)",
      "Taxa padrão na Chaos Machine e nas Joias",
      "1 Dungeon por dia",
      "Progresso completo sem pagar nada",
    ],
  },
  {
    tier: 1,
    name: "VIP",
    tag: "Plano único · R$ 10,00 / 30 dias",
    perks: [
      "+25% EXP e Master EXP",
      "-25% de custo em Zen no /reset",
      "+2 baús extras (Baú 1, 2 e 3 clicáveis na janela do Baú)",
      "+10% de chance de sucesso na Chaos Machine e em Joias",
      "3 Dungeons diárias (vs 1 Free)",
      "Zero bônus de dano ou defesa em PvP",
    ],
  },
];

export default async function VipPage() {
  const session = await getSession();

  return (
    <>
      <section className="page-hero page-hero-art">
        <ForgeEmbers density="subtle" />
        <div className="container">
          <span className="eyebrow">Plano único · Free vs VIP</span>
          <h1>VIP {site.name}</h1>
          <p>Simples e direto: um único plano VIP com mais conforto, mais baús e bônus justo — sem venda de poder em PvP. VIP Mensal e Baús Extras permanentes por R$ 10,00.</p>
        </div>
      </section>
      <section className="container section">
        <VipStore initialLoggedIn={Boolean(session)} />

        <div className="panel-title" style={{ marginTop: 36 }}>
          <h2 className="block-title">Comparativo Free vs VIP</h2>
        </div>
        <div className="grid-2">
          {plans.map((p) => (
            <div className="panel feature" key={p.name}>
              <div className="feature-icon">{p.tier === 1 ? "♛" : "◆"}</div>
              <h3>
                {p.name} · {p.tag}
              </h3>
              <ul style={{ margin: "12px 0 0", paddingLeft: 18, color: "var(--muted)", display: "grid", gap: 6 }}>
                {p.perks.map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="panel" style={{ marginTop: 28, padding: 20 }}>
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Os bônus de <strong>+25% EXP</strong> e <strong>+10% na Chaos Machine e em Joias</strong> são aplicados automaticamente ao entrar no jogo. O +25% multiplica a EXP dinâmica da sua faixa de resets (de 200x até 80x; Master EXP de 100x até 40x), e o desconto de 25% vale sobre o custo de <strong>8.000.000 × número do reset</strong> em Zen.
            Os <strong>Baús 1, 2 e 3</strong> podem ser alternados clicando direto nos botões dentro da janela do Baú, sem precisar digitar comandos.{" "}
            Se o VIP expirar, os baús extras que ainda tiverem itens ou Zen continuam acessíveis em modo <strong>somente retirada</strong>: você pode retirar o que guardou, mas não colocar itens novos até renovar o VIP.
            Os <strong>Baús Extras Permanentes</strong> são pagamento único e continuam disponíveis mesmo sem VIP (até 5 baús no total com VIP ativo).{" "}
            {!session ? <Link href="/login?next=/vip">Entre na sua conta</Link> : null}
            {!session ? " para comprar." : null}
          </p>
        </div>
      </section>
    </>
  );
}
