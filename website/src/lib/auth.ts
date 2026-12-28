import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { getPool } from "@/lib/db";

export const SESSION_COOKIE = "muforja_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 dias

// Segredo estável de fallback (usado apenas se SESSION_SECRET não estiver definido no ambiente).
const FALLBACK_SECRET = "muforja-" + "9f2c7e41b6d84a0e5c3f1a7d2b8e6c90" + "-session-v1";

function secret(): string {
  return process.env.SESSION_SECRET || FALLBACK_SECRET;
}

export type SessionPayload = { accountId: string; loginName: string; exp: number };

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

export function createSessionToken(accountId: string, loginName: string): string {
  const payload: SessionPayload = {
    accountId,
    loginName,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE,
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.accountId || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE,
  secure: false,
};

/** Lê e valida a sessão a partir dos cookies da requisição atual (Server Components / Route Handlers). */
export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

/** Lê a sessão a partir de um Request (útil em rotas chamadas por fetch). */
export function getSessionFromRequest(req: Request): SessionPayload | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === SESSION_COOKIE) return verifySessionToken(decodeURIComponent(rest.join("=")));
  }
  return null;
}

export type VerifiedAccount = { id: string; loginName: string; email: string | null };

/** Confere login + senha contra data."Account" (bcrypt $2a$11$ do OpenMU). */
export async function verifyCredentials(loginName: string, password: string): Promise<VerifiedAccount | null> {
  if (!loginName || !password) return null;
  const { rows } = await getPool().query<{ id: string; login: string; email: string | null; hash: string | null; state: number; ban_until: Date | null }>(
    `SELECT "Id" AS id, "LoginName" AS login, "EMail" AS email, "PasswordHash" AS hash, "State" AS state, "BanUntil" AS ban_until
     FROM data."Account"
     WHERE lower("LoginName") = lower($1) AND COALESCE("IsBot", false) = false AND COALESCE("IsTemplate", false) = false
     LIMIT 1`,
    [loginName.trim()],
  );
  const row = rows[0];
  if (!row || !row.hash) return null;
  const ok = await bcrypt.compare(password, row.hash);
  if (!ok) return null;
  if (row.state === 4 || row.state === 5) return null; // Banned / TemporarilyBanned
  if (row.ban_until && new Date(row.ban_until).getTime() > Date.now()) return null;
  return { id: row.id, loginName: row.login, email: row.email };
}

/** Gera hash no mesmo formato do OpenMU (BCrypt.Net, custo 11, prefixo $2a$). */
export function hashPassword(password: string): string {
  const salt = bcrypt.genSaltSync(11);
  return bcrypt.hashSync(password, salt.replace(/^\$2b\$/, "$2a$"));
}

export function randomSecret(): string {
  return randomBytes(32).toString("hex");
}
