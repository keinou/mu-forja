import type { Metadata } from "next";
import { ForgeEmbers } from "@/components/ForgeEmbers";
import { site } from "@/config/site";
import { DUNGEON_CRIPTA, getDungeonRanking, type DungeonRankRow } from "@/lib/dungeons";
import { DungeonsClient } from "./DungeonsClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Dungeons — ${site.name}` };

export default async function DungeonsPage() {
  let initialRanking: DungeonRankRow[] = [];
  let initialPartyRanking: DungeonRankRow[] = [];
  try {
    [initialRanking, initialPartyRanking] = await Promise.all([
      getDungeonRanking(DUNGEON_CRIPTA.key, 1, 10, "solo"),
      getDungeonRanking(DUNGEON_CRIPTA.key, 1, 10, "party"),
    ]);
  } catch {
    initialRanking = [];
    initialPartyRanking = [];
  }

  return (
    <>
      <section className="page-hero page-hero-art">
        <ForgeEmbers density="subtle" />
        <div className="container">
          <span className="eyebrow">Instância PvE · Speedrun</span>
          <h1>{DUNGEON_CRIPTA.name}</h1>
          <p>{DUNGEON_CRIPTA.description}</p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 48 }}>
        <DungeonsClient dungeon={DUNGEON_CRIPTA} initialRanking={initialRanking} initialPartyRanking={initialPartyRanking} />
      </section>
    </>
  );
}
