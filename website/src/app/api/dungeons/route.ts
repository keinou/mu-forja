import { NextResponse } from "next/server";
import { DUNGEON_CRIPTA, getDungeonRanking, getDungeonDailyUsage, parseDungeonMode } from "@/lib/dungeons";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const dungeonKey = (url.searchParams.get("dungeon") || DUNGEON_CRIPTA.key).trim().toLowerCase();
  const tierParam = Number(url.searchParams.get("tier") || "1");
  const tier = Math.min(5, Math.max(1, Number.isFinite(tierParam) ? Math.floor(tierParam) : 1));
  const character = url.searchParams.get("character")?.trim() || "";
  const mode = parseDungeonMode(url.searchParams.get("mode"));

  try {
    const [soloRanking, partyRanking] = await Promise.all([
      getDungeonRanking(dungeonKey, tier, 10, "solo"),
      getDungeonRanking(dungeonKey, tier, 10, "party"),
    ]);
    const ranking = mode === "party" ? partyRanking : soloRanking;
    const activeTier = DUNGEON_CRIPTA.tiers[tier - 1] ?? DUNGEON_CRIPTA.tiers[0];
    return NextResponse.json(
      {
        dungeon: DUNGEON_CRIPTA,
        selectedTier: tier,
        tierMeta: activeTier,
        mode,
        ranking,
        soloRanking,
        partyRanking,
        dailyLimitFree: 1,
        dailyLimitVip: 3,
        dailyLimitLabel: "1 entrada/dia (Free) · 3 entradas/dia (VIP)",
        ...(character ? await getDungeonDailyUsage(character) : {}),
      },
      { headers: CORS_HEADERS },
    );
  } catch (e) {
    console.error("dungeons api error", e);
    return NextResponse.json(
      { message: "Não foi possível carregar o ranking da dungeon agora." },
      { status: 503, headers: CORS_HEADERS },
    );
  }
}
