import { NextResponse } from "next/server";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions, verifyCredentials } from "@/lib/auth";
import { accountSummary } from "@/lib/account";
import { checkRateLimit, clearRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit("login:ip:" + ip, 15, 5 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { ok: false, message: "Muitas tentativas de login. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } },
    );
  }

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

  const userKey = "login:user:" + loginName.toLowerCase();
  const userLimit = checkRateLimit(userKey, 5, 5 * 60_000);
  if (!userLimit.allowed) {
    return NextResponse.json(
      { ok: false, message: "Muitas tentativas nesta conta. Tente novamente em alguns minutos." },
      { status: 429, headers: { "Retry-After": String(userLimit.retryAfterSeconds) } },
    );
  }

  try {
    const account = await verifyCredentials(loginName, password);
    if (!account) {
      return NextResponse.json({ ok: false, message: "Login ou senha incorretos." }, { status: 401 });
    }
    clearRateLimit(userKey);
    const summary = await accountSummary(account.id);
    const res = NextResponse.json({ ok: true, account: summary, redirect: "/account" });
    res.cookies.set(SESSION_COOKIE, createSessionToken(account.id, account.loginName), sessionCookieOptions);
    return res;
  } catch (e) {
    console.error("login error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível entrar agora. Tente novamente." }, { status: 500 });
  }
}
