import type { Metadata } from "next";
import { site } from "@/config/site";
import { topCharacters, topGuilds, type RankedCharacter, type RankedGuild } from "@/lib/rankings";
import { RankingsClient } from "./RankingsClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Ranking — ${site.name}` };

export default async function RankingsPage() {
  let characters: RankedCharacter[] = [];
  let guilds: RankedGuild[] = [];
  let error = false;
  try {
    [characters, guilds] = await Promise.all([topCharacters(100), topGuilds(30)]);
  } catch {
    error = true;
  }
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Salão dos heróis</span>
          <h1>Ranking</h1>
          <p>Os guerreiros e guilds mais poderosos de {site.name}, direto do banco do servidor.</p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 40 }}>
        {error ? <div className="panel empty">Não foi possível carregar o ranking agora.</div> : <RankingsClient characters={characters} guilds={guilds} />}
      </section>
    </>
  );
}
