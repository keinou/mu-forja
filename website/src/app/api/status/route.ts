import { NextResponse } from "next/server";
import { fetchServerStatus } from "@/lib/status";
import { serverCounts } from "@/lib/rankings";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await fetchServerStatus();
  let counts: { accounts: number; characters: number; guilds: number } | null = null;
  let database = true;
  try {
    counts = await serverCounts();
  } catch {
    database = false;
  }
  return NextResponse.json({ ...status, database, counts, checkedAt: new Date().toISOString() });
}
