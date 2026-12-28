import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { site } from "@/config/site";
import { getSession } from "@/lib/auth";
import { charactersOfAccount } from "@/lib/account";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Bestiário & Pets — ${site.name}` };

export default async function BestiaryPage({ searchParams }: { searchParams: Promise<{ character?: string; tier?: string; q?: string }> }) {
  const params = await searchParams;
  const session = await getSession();

  if (session) {
    const qs = new URLSearchParams();
    qs.set("tab", "bestiary");
    const requested = params.character?.trim() || "";
    if (requested) {
      try {
        const mine = await charactersOfAccount(session.accountId);
        const own = mine.find((c) => c.name.toLowerCase() === requested.toLowerCase());
        if (own) qs.set("character", own.name);
      } catch {
        /* ignore foreign or failed lookup */
      }
    }
    if (params.tier?.trim()) qs.set("tier", params.tier.trim());
    if (params.q?.trim()) qs.set("q", params.q.trim());
    redirect("/account?" + qs.toString());
  }

  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <h1>Bestiário & Pets</h1>
          <p>O progresso do bestiário fica dentro da sua conta. Entre para ver somente os seus personagens.</p>
        </div>
      </section>
      <section className="container section">
        <div className="panel account-locked" style={{ padding: 32, textAlign: "center" }}>
          <h2>Entre para ver o seu bestiário</h2>
          <p style={{ color: "var(--muted)" }}>O bestiário e os pets de cada personagem só aparecem para a conta dona deles.</p>
          <div className="hero-cta" style={{ justifyContent: "center" }}>
            <Link href="/login?next=/bestiary" className="btn btn-gold">Entrar</Link>
            <Link href="/register" className="btn btn-ghost">Criar Conta</Link>
          </div>
        </div>
      </section>
    </>
  );
}
