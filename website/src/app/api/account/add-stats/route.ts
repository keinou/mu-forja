import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { STAT_IDS, isCharacterOnline, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

type StatKey = "str" | "agi" | "vit" | "ene" | "cmd";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, message: "Faça login para distribuir pontos." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Requisição inválida." }, { status: 400 });
  }
  const ref = { id: typeof body.characterId === "string" ? body.characterId : undefined, name: typeof body.character === "string" ? body.character : undefined };
  const add: Record<StatKey, number> = { str: 0, agi: 0, vit: 0, ene: 0, cmd: 0 };
  for (const k of Object.keys(add) as StatKey[]) {
    const n = Number(body[k] ?? 0);
    if (!Number.isInteger(n) || n < 0 || n > 65000) {
      return NextResponse.json({ ok: false, message: "Informe quantidades inteiras e positivas." }, { status: 400 });
    }
    add[k] = n;
  }
  const total = add.str + add.agi + add.vit + add.ene + add.cmd;
  if (total <= 0) return NextResponse.json({ ok: false, message: "Informe ao menos 1 ponto para distribuir." }, { status: 400 });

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
      return NextResponse.json({ ok: false, message: `${owned.name} está online no jogo. Saia do jogo antes de distribuir pontos pelo site.` }, { status: 409 });
    }
    const locked = await client.query<{ lup: number }>(
      `SELECT "LevelUpPoints" AS lup FROM data."Character" WHERE "Id" = $1 AND "AccountId" = $2 FOR UPDATE`,
      [owned.id, session.accountId],
    );
    const free = Number(locked.rows[0]?.lup ?? 0);
    if (total > free) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, message: `Pontos insuficientes: você tem ${free} ponto(s) livre(s).` }, { status: 400 });
    }
    if (add.cmd > 0) {
      const hasCmd = await client.query(
        `SELECT 1 FROM data."StatAttribute" WHERE "CharacterId" = $1 AND "DefinitionId" = $2::uuid`,
        [owned.id, STAT_IDS.cmd],
      );
      if (!hasCmd.rowCount) {
        await client.query("ROLLBACK");
        return NextResponse.json({ ok: false, message: "Somente Dark Lord usa pontos de Comando (CMD)." }, { status: 400 });
      }
    }
    for (const k of Object.keys(add) as StatKey[]) {
      if (add[k] <= 0) continue;
      await client.query(
        `UPDATE data."StatAttribute" SET "Value" = "Value" + $1 WHERE "CharacterId" = $2 AND "DefinitionId" = $3::uuid`,
        [add[k], owned.id, STAT_IDS[k]],
      );
    }
    await client.query(
      `UPDATE data."Character" SET "LevelUpPoints" = "LevelUpPoints" - $1 WHERE "Id" = $2 AND "AccountId" = $3`,
      [total, owned.id, session.accountId],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, message: `${total} ponto(s) distribuído(s) em ${owned.name}. Restam ${free - total}.` });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("add-stats error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível distribuir os pontos agora." }, { status: 500 });
  } finally {
    client.release();
  }
}
