import { NextResponse } from "next/server";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions, verifyCredentials } from "@/lib/auth";
import { accountSummary } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
  }
  const loginName = String(body.loginName ?? body.login ?? "").trim();
  const password = String(body.password ?? "");
  if (!loginName || !password) {
    return NextResponse.json({ ok: false, message: "Informe login e senha." }, { status: 400 });
  }
  try {
    const account = await verifyCredentials(loginName, password);
    if (!account) {
      return NextResponse.json({ ok: false, message: "Login ou senha incorretos." }, { status: 401 });
    }
    const summary = await accountSummary(account.id);
    const res = NextResponse.json({ ok: true, account: summary, redirect: "/account" });
    res.cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.loginName), sessionCookieOptions);
    return res;
  } catch (e) {
    console.error("login error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível entrar agora. Tente novamente." }, { status: 500 });
  }
}
