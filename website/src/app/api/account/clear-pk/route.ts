import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { PK_CLEAR_COST, isCharacterOnline, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, message: "Faça login para limpar o PK." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
  }
  const ref = { id: typeof body.characterId === "string" ? body.characterId : undefined, name: typeof body.character === "string" ? body.character : undefined };
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const owned = await ownedCharacter(session.accountId, ref);
    if (!owned) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, message: "Personagem não encontrado nesta conta." }, { status: 404 });
    }
    if (await isCharacterOnline(owned.name)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, message: `${owned.name} está online no jogo. Saia do jogo ou use /pkclear.` }, { status: 409 });
    }
    const locked = await client.query<{ state: number; pk: number; inv: string }>(
      `SELECT "State" AS state, "PlayerKillCount" AS pk, "InventoryId" AS inv FROM data."Character" WHERE "Id" = $1 AND "AccountId" = $2 FOR UPDATE`,
      [owned.id, session.accountId],
    );
    const c = locked.rows[0];
    if (!c || (Number(c.pk) === 0 && Number(c.state) < 4)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, message: `${owned.name} não está PK. Nada para limpar.` }, { status: 400 });
    }
    const debit = await client.query(
      `UPDATE data."ItemStorage" SET "Money" = "Money" - $1 WHERE "Id" = $2 AND "Money" >= $1`,
      [PK_CLEAR_COST, c.inv],
    );
    if (debit.rowCount !== 1) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, message: `Zen insuficiente no inventário de ${owned.name}. Limpar PK custa ${PK_CLEAR_COST.toLocaleString("pt-BR")} Zen.` }, { status: 402 });
    }
    // HeroState.Normal = 3
    await client.query(
      `UPDATE data."Character" SET "State" = 3, "StateRemainingSeconds" = 0, "PlayerKillCount" = 0 WHERE "Id" = $1 AND "AccountId" = $2`,
      [owned.id, session.accountId],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, message: `PK de ${owned.name} limpo! Foram cobrados ${PK_CLEAR_COST.toLocaleString("pt-BR")} Zen.` });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("clear-pk error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível limpar o PK agora." }, { status: 500 });
  } finally {
    client.release();
  }
}
