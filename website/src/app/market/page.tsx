import type { Metadata } from "next";
import { site } from "@/config/site";
import { listCharacters } from "@/lib/customFeatures";
import { getSession } from "@/lib/auth";
import { charactersOfAccount } from "@/lib/account";
import { MarketClient } from "./MarketClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Mercado — ${site.name}` };

export default async function MarketPage() {
  let characters: { name: string; className: string | null }[] = [];
  try {
    characters = await listCharacters();
  } catch {
    characters = [];
  }
  const session = await getSession();
  let myCharacters: { name: string; className: string | null }[] = [];
  if (session) {
    try {
      myCharacters = (await charactersOfAccount(session.accountId)).map((c) => ({ name: c.name, className: c.className }));
    } catch {
      myCharacters = [];
    }
  }
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Casa de comércio entre jogadores</span>
          <h1>Mercado</h1>
          <p>Compre e venda itens por Zen ou Joias usando o Banco de Joias da sua conta. O item fica em custódia no servidor até a compra, e a entrega é feita no jogo com /market claim.</p>
        </div>
      </section>
      <section className="container section">
        <MarketClient characters={characters} loggedIn={Boolean(session)} loginName={session?.loginName ?? null} myCharacters={myCharacters} />
      </section>
    </>
  );
}
