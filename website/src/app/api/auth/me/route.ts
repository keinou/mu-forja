import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { accountSummary } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ authenticated: false, account: null });
  try {
    const account = await accountSummary(session.accountId);
    if (!account) return NextResponse.json({ authenticated: false, account: null });
    return NextResponse.json({ authenticated: true, account });
  } catch (e) {
    console.error("me error", e);
    return NextResponse.json({ authenticated: false, account: null, error: "unavailable" }, { status: 503 });
  }
}
