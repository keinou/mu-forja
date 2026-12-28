import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { isCharacterOnline, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, message: "Faça login para resetar pontos." }, { status: 401 });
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
      return NextResponse.json({ ok: false, message: `${owned.name} está online no jogo. Saia do jogo antes de resetar pontos pelo site.` }, { status: 409 });
    }
    await client.query(`SELECT 1 FROM data."Character" WHERE "Id" = $1 AND "AccountId" = $2 FOR UPDATE`, [owned.id, session.accountId]);
    const stats = await client.query<{ id: string; value: number; base: number }>(
      `SELECT sa."Id" AS id, sa."Value" AS value, sd."BaseValue" AS base
       FROM data."StatAttribute" sa
       JOIN config."StatAttributeDefinition" sd ON sd."AttributeId" = sa."DefinitionId" AND sd."CharacterClassId" = $2
       WHERE sa."CharacterId" = $1 AND sd."IncreasableByPlayer" = true
       FOR UPDATE OF sa`,
      [owned.id, owned.class_id],
    );
    let refund = 0;
    for (const s of stats.rows) {
      const diff = Math.max(0, Math.floor(Number(s.value)) - Math.floor(Number(s.base)));
      if (diff > 0) {
        refund += diff;
        await client.query(`UPDATE data."StatAttribute" SET "Value" = $1 WHERE "Id" = $2`, [Math.floor(Number(s.base)), s.id]);
      }
    }
    if (refund === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, message: `${owned.name} já está com os atributos base. Nada para devolver.` }, { status: 400 });
    }
    await client.query(
      `UPDATE data."Character" SET "LevelUpPoints" = "LevelUpPoints" + $1 WHERE "Id" = $2 AND "AccountId" = $3`,
      [refund, owned.id, session.accountId],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, message: `Pontos de ${owned.name} resetados: ${refund} ponto(s) devolvido(s) para redistribuir.` });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("reset-stats error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível resetar os pontos agora." }, { status: 500 });
  } finally {
    client.release();
  }
}
