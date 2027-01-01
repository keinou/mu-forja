import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { getPool } from "@/lib/db";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

const LOGIN_RE = /^[A-Za-z0-9_]{4,10}$/;
const PRINTABLE_ASCII = /^[\x21-\x7E]{4,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit("register:ip:" + ip, 5, 15 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { ok: false, message: "Muitos cadastros deste endereço. Tente novamente mais tarde." },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } },
    );
  }
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
  }

  const login = String(body.login ?? "").trim();
  const email = String(body.email ?? "").trim();
  const password = String(body.password ?? "");
  const confirm = String(body.confirm ?? "");

  const errors: Record<string, string> = {};
  if (!LOGIN_RE.test(login)) errors.login = "Use de 4 a 10 caracteres: letras, números ou _.";
  if (!email || email.length > 60 || !EMAIL_RE.test(email)) errors.email = "Informe um e-mail válido.";
  if (!PRINTABLE_ASCII.test(password)) errors.password = "A senha deve ter de 4 a 20 caracteres, sem espaços.";
  if (password !== confirm) errors.confirm = "As senhas não conferem.";
  if (Object.keys(errors).length) {
    return NextResponse.json({ ok: false, message: "Confira os campos destacados.", errors }, { status: 400 });
  }

  const pool = getPool();
  try {
    const dup = await pool.query(
      `SELECT 1 FROM data."Account" WHERE lower("LoginName") = lower($1) LIMIT 1`,
      [login],
    );
    if (dup.rowCount) {
      return NextResponse.json(
        { ok: false, message: "Esse login já está em uso.", errors: { login: "Esse login já está em uso." } },
        { status: 409 },
      );
    }

    // Mesmo formato usado pelo OpenMU (BCrypt.Net, custo 11, prefixo $2a$).
    const salt = bcrypt.genSaltSync(11);
    const hash = bcrypt.hashSync(password, salt.replace(/^\$2b\$/, "$2a$"));

    const insertedId = randomUUID();
    await pool.query(
      `INSERT INTO data."Account"
         ("Id", "LoginName", "PasswordHash", "SecurityCode", "EMail", "RegistrationDate",
          "State", "TimeZone", "VaultPassword", "IsVaultExtended", "LanguageIsoCode")
       VALUES ($1, $2, $3, '', $4, now(), 0, 0, '', false, 'pt')`,
      [insertedId, login, hash, email],
    );

    const res = NextResponse.json(
      { ok: true, login, redirect: "/account", message: `Conta ${login} criada com sucesso! Você já está conectado.` },
      { status: 201 },
    );
    res.cookies.set(SESSION_COOKIE, createSessionToken(insertedId, login), sessionCookieOptions);
    return res;
  } catch (e: unknown) {
    const code = (e as { code?: string })?.code;
    if (code === "23505") {
      return NextResponse.json(
        { ok: false, message: "Esse login já está em uso.", errors: { login: "Esse login já está em uso." } },
        { status: 409 },
      );
    }
    console.error("register error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível criar a conta agora. Tente novamente." }, { status: 500 });
  }
}
