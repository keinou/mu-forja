import { NextResponse } from "next/server";
import { topCharacters, topGuilds } from "@/lib/rankings";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 100);
  try {
    const [characters, guilds] = await Promise.all([topCharacters(limit), topGuilds(20)]);
    return NextResponse.json({ characters, guilds });
  } catch (e) {
    console.error("rankings error", e);
    return NextResponse.json({ message: "Não foi possível consultar o ranking agora." }, { status: 503 });
  }
}
