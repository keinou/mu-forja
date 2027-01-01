import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import bcrypt from "bcryptjs";
import { getSession, hashPassword } from "@/lib/auth";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

const PRINTABLE_ASCII = /^[\x21-\x7E]{4,20}$/;

export async function POST(req: Request) {
  const session = await getSession();
  const ip = getClientIp(req);
  const pwLimit = checkRateLimit("pw:" + (session?.accountId ?? ip), 5, 15 * 60_000);
  if (!pwLimit.allowed) {
    return NextResponse.json(
      { ok: false, message: "Muitas tentativas de troca de senha. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(pwLimit.retryAfterSeconds) } },
    );
  }
  if (!session) return NextResponse.json({ ok: false, message: "Faça login para trocar a senha." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
  }
  const current = String(body.currentPassword ?? body.current ?? "");
  const next = String(body.newPassword ?? body.password ?? "");
  const confirm = body.confirm ?? body.confirmPassword;
  if (!current) return NextResponse.json({ ok: false, message: "Informe a senha atual." }, { status: 400 });
  if (!PRINTABLE_ASCII.test(next)) {
    return NextResponse.json({ ok: false, message: "A nova senha deve ter de 4 a 20 caracteres, sem espaços." }, { status: 400 });
  }
  if (confirm !== undefined && String(confirm) !== next) {
    return NextResponse.json({ ok: false, message: "A confirmação não confere com a nova senha." }, { status: 400 });
  }
  try {
    const pool = getPool();
    const { rows } = await pool.query<{ hash: string }>(`SELECT "PasswordHash" AS hash FROM data."Account" WHERE "Id" = $1`, [session.accountId]);
    const hash = rows[0]?.hash;
    if (!hash || !(await bcrypt.compare(current, hash))) {
      return NextResponse.json({ ok: false, message: "A senha atual está incorreta." }, { status: 403 });
    }
    await pool.query(`UPDATE data."Account" SET "PasswordHash" = $1 WHERE "Id" = $2`, [hashPassword(next), session.accountId]);
    return NextResponse.json({ ok: true, message: "Senha alterada com sucesso! Use a nova senha no jogo e no site." });
  } catch (e) {
    console.error("password error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível trocar a senha agora." }, { status: 500 });
  }
}
