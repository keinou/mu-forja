import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

function clear(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}

export async function POST() {
  return clear(NextResponse.json({ ok: true }));
}

export async function GET(req: Request) {
  return clear(NextResponse.redirect(new URL("/", req.url)));
}
