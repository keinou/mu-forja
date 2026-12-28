import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { site } from "@/config/site";
import { Corners } from "@/components/Corners";
import { LoginForm } from "@/components/LoginForm";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Entrar — ${site.name}` };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await getSession();
  const params = await searchParams;
  const next = params.next && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/account";
  if (session) redirect(next);
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Área do jogador</span>
          <h1>Entrar</h1>
          <p>Use o mesmo login e senha do jogo para acessar sua conta, personagens e o mercado.</p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 40 }}>
        <div className="panel panel-ornate form-shell" style={{ maxWidth: 1000, margin: "0 auto" }}>
          <Corners />
          <div className="form-aside">
            <span className="eyebrow">Bem-vindo de volta</span>
            <h2 className="gold-text">{site.tagline}</h2>
            <p style={{ color: "var(--muted)" }}>Na sua conta você pode:</p>
            <ul>
              <li>Ver seus personagens, atributos e itens equipados</li>
              <li>Distribuir pontos, limpar PK e resetar atributos</li>
              <li>Acompanhar o Banco de Joias e seus anúncios no Mercado</li>
              <li>Ver o Bestiário, o Passe da Forja e o seu VIP</li>
            </ul>
            <p style={{ color: "var(--muted)", marginTop: 20 }}>
              Ainda não tem conta? <Link href="/register" style={{ color: "var(--gold-bright)" }}>Cadastre-se grátis</Link>.
            </p>
          </div>
          <div className="form-body">
            <LoginForm redirectTo={next} />
          </div>
        </div>
      </section>
    </>
  );
}
