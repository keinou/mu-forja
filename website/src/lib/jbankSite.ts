import { getPool } from "@/lib/db";
import { isCharacterOnline } from "@/lib/account";
import type { Bank } from "@/components/JewelBankChips";

export const JBANK_CURRENCIES = ["bless", "soul", "chaos", "life", "creation", "zen"] as const;
export type JBankCurrency = (typeof JBANK_CURRENCIES)[number];

const JEWEL_DEF: Record<Exclude<JBankCurrency, "zen">, { group: number; number: number; label: string }> = {
  bless: { group: 14, number: 13, label: "Jewel of Bless" },
  soul: { group: 14, number: 14, label: "Jewel of Soul" },
  chaos: { group: 12, number: 15, label: "Jewel of Chaos" },
  life: { group: 14, number: 16, label: "Jewel of Life" },
  creation: { group: 14, number: 22, label: "Jewel of Creation" },
};

const MAX_ZEN = 2_000_000_000;
const FIRST_BAG_SLOT = 12;
const LAST_BAG_SLOT = 75; // 12 + 64 - 1 (8x8 bag)

type Result = { status: number; body: Record<string, unknown> };

function fail(status: number, message: string): Result {
  return { status, body: { ok: false, message } };
}

export type JBankInput = {
  characterName: string;
  action: "deposit" | "withdraw";
  currency: JBankCurrency;
  amount: number | "all";
};

export function parseJBankInput(body: Record<string, unknown>): { ok: true; value: JBankInput } | { ok: false; message: string } {
  const characterName = typeof body.characterName === "string" ? body.characterName.trim() : "";
  const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "";
  const currency = typeof body.currency === "string" ? body.currency.trim().toLowerCase() : "";
  if (!characterName) return { ok: false, message: "Informe o personagem." };
  if (action !== "deposit" && action !== "withdraw") return { ok: false, message: "Ação inválida. Use deposit ou withdraw." };
  if (!(JBANK_CURRENCIES as readonly string[]).includes(currency)) {
    return { ok: false, message: "Moeda inválida. Use bless, soul, chaos, life, creation ou zen." };
  }
  const rawAmt = body.amount;
  if (typeof rawAmt === "string" && (rawAmt.trim().toLowerCase() === "all" || rawAmt.trim().toLowerCase() === "tudo")) {
    if (action !== "deposit") return { ok: false, message: "Informe a quantidade numérica para sacar." };
    return { ok: true, value: { characterName, action, currency: currency as JBankCurrency, amount: "all" } };
  }
  const amount = typeof rawAmt === "number" ? rawAmt : typeof rawAmt === "string" && rawAmt.trim() !== "" ? Number(rawAmt) : NaN;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return { ok: false, message: "Quantidade inválida." };
  }
  if (currency !== "zen" && amount > 64) {
    return { ok: false, message: "Mova no máximo 64 joias por vez." };
  }
  if (currency === "zen" && amount > MAX_ZEN) {
    return { ok: false, message: "Quantidade de Zen acima do limite." };
  }
  return { ok: true, value: { characterName, action, currency: currency as JBankCurrency, amount } };
}

function rowToBank(row: { bless: number; soul: number; chaos: number; life: number; creation: number; zen_escrow: string | number }): Bank {
  return {
    bless: Number(row.bless ?? 0),
    soul: Number(row.soul ?? 0),
    chaos: Number(row.chaos ?? 0),
    life: Number(row.life ?? 0),
    creation: Number(row.creation ?? 0),
    zen: Number(row.zen_escrow ?? 0),
  };
}

export async function jbankMoveFromSite(accountId: string, input: JBankInput): Promise<Result> {
  const pool = getPool();
  const found = await pool.query<{ id: string; name: string; inv: string }>(
    `SELECT "Id" AS id, "Name" AS name, "InventoryId" AS inv
     FROM data."Character"
     WHERE lower("Name") = lower($1) AND "AccountId" = $2`,
    [input.characterName, accountId],
  );
  const character = found.rows[0];
  if (!character) {
    return fail(403, "Personagem não encontrado na sua conta.");
  }
  if (!character.inv) return fail(404, "Inventário do personagem não encontrado.");

  if (await isCharacterOnline(character.name)) {
    return fail(
      409,
      `${character.name} está online no jogo. Use os botões do Banco de Joias na janela F11 dentro do jogo, ou saia até a tela de login para mover pelo site.`,
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO custom.account_jewel_bank (account_id) VALUES ($1) ON CONFLICT DO NOTHING", [accountId]);
    const bankRes = await client.query<{ bless: number; soul: number; chaos: number; life: number; creation: number; zen_escrow: string }>(
      "SELECT bless, soul, chaos, life, creation, zen_escrow FROM custom.account_jewel_bank WHERE account_id = $1 FOR UPDATE",
      [accountId],
    );
    const bank = bankRes.rows[0];

    if (input.currency === "zen") {
      const stRes = await client.query<{ money: number }>(
        `SELECT "Money" AS money FROM data."ItemStorage" WHERE "Id" = $1 FOR UPDATE`,
        [character.inv],
      );
      const invMoney = Number(stRes.rows[0]?.money ?? 0);
      const escrow = Number(bank.zen_escrow ?? 0);

      if (input.action === "deposit") {
        const qty = input.amount === "all" ? invMoney : input.amount;
        if (qty <= 0 || invMoney < qty) {
          await client.query("ROLLBACK");
          return fail(400, `${character.name} não tem Zen suficiente na mochila.`);
        }
        await client.query(`UPDATE data."ItemStorage" SET "Money" = "Money" - $1 WHERE "Id" = $2`, [qty, character.inv]);
        const updated = await client.query(
          "UPDATE custom.account_jewel_bank SET zen_escrow = zen_escrow + $1, updated_at = now() WHERE account_id = $2 RETURNING bless, soul, chaos, life, creation, zen_escrow",
          [qty, accountId],
        );
        await client.query("COMMIT");
        return {
          status: 200,
          body: { ok: true, message: `Depositado ${qty.toLocaleString("pt-BR")} Zen no Banco de Joias.`, bank: rowToBank(updated.rows[0]) },
        };
      } else {
        const qty = input.amount as number;
        if (escrow < qty) {
          await client.query("ROLLBACK");
          return fail(400, "Saldo insuficiente de Zen no Banco de Joias.");
        }
        if (invMoney + qty > MAX_ZEN) {
          await client.query("ROLLBACK");
          return fail(400, "Esse saque ultrapassa o limite de 2.000.000.000 Zen na mochila.");
        }
        await client.query(`UPDATE data."ItemStorage" SET "Money" = "Money" + $1 WHERE "Id" = $2`, [qty, character.inv]);
        const updated = await client.query(
          "UPDATE custom.account_jewel_bank SET zen_escrow = zen_escrow - $1, updated_at = now() WHERE account_id = $2 RETURNING bless, soul, chaos, life, creation, zen_escrow",
          [qty, accountId],
        );
        await client.query("COMMIT");
        return {
          status: 200,
          body: { ok: true, message: `Sacado ${qty.toLocaleString("pt-BR")} Zen para a mochila de ${character.name}.`, bank: rowToBank(updated.rows[0]) },
        };
      }
    }

    // Jewel deposit / withdraw
    const col = input.currency; // validated against JBANK_CURRENCIES whitelist
    const defInfo = JEWEL_DEF[col];

    if (input.action === "deposit") {
      const itemsRes = await client.query<{ id: string }>(
        `SELECT i."Id" AS id
         FROM data."Item" i
         JOIN config."ItemDefinition" d ON d."Id" = i."DefinitionId"
         WHERE i."ItemStorageId" = $1
           AND i."ItemSlot" BETWEEN $2 AND $3
           AND d."Group" = $4
           AND d."Number" = $5
         ORDER BY i."ItemSlot" ASC`,
        [character.inv, FIRST_BAG_SLOT, LAST_BAG_SLOT, defInfo.group, defInfo.number],
      );
      const avail = itemsRes.rows.length;
      const qty = input.amount === "all" ? avail : input.amount;
      if (qty <= 0 || avail < qty) {
        await client.query("ROLLBACK");
        return fail(400, `${character.name} tem ${avail} ${defInfo.label} na mochila.`);
      }
      const ids = itemsRes.rows.slice(0, qty).map((r) => r.id);
      await client.query(`DELETE FROM data."Item" WHERE "Id" = ANY($1::uuid[])`, [ids]);
      const updated = await client.query(
        `UPDATE custom.account_jewel_bank SET ${col} = ${col} + $1, updated_at = now() WHERE account_id = $2 RETURNING bless, soul, chaos, life, creation, zen_escrow`,
        [qty, accountId],
      );
      await client.query("COMMIT");
      return {
        status: 200,
        body: { ok: true, message: `Depositado ${qty}x ${defInfo.label} no Banco de Joias.`, bank: rowToBank(updated.rows[0]) },
      };
    } else {
      const qty = input.amount as number;
      const currentBal = Number(bank[col] ?? 0);
      if (currentBal < qty) {
        await client.query("ROLLBACK");
        return fail(400, `Saldo insuficiente de ${defInfo.label} no Banco de Joias (você tem ${currentBal}).`);
      }
      const defRow = await client.query<{ id: string }>(
        `SELECT "Id" AS id FROM config."ItemDefinition" WHERE "Group" = $1 AND "Number" = $2 LIMIT 1`,
        [defInfo.group, defInfo.number],
      );
      const defId = defRow.rows[0]?.id;
      if (!defId) {
        await client.query("ROLLBACK");
        return fail(500, "Definição da joia não encontrada no banco.");
      }

      // Build 8x8 occupancy bitmap for slots 12..75
      const occRes = await client.query<{ slot: number; w: number; h: number }>(
        `SELECT i."ItemSlot" AS slot, COALESCE(d."Width", 1) AS w, COALESCE(d."Height", 1) AS h
         FROM data."Item" i
         LEFT JOIN config."ItemDefinition" d ON d."Id" = i."DefinitionId"
         WHERE i."ItemStorageId" = $1 AND i."ItemSlot" BETWEEN $2 AND $3`,
        [character.inv, FIRST_BAG_SLOT, LAST_BAG_SLOT],
      );
      const used = new Uint8Array(64);
      for (const r of occRes.rows) {
        const idx = Number(r.slot) - FIRST_BAG_SLOT;
        const sx = idx % 8;
        const sy = Math.floor(idx / 8);
        const w = Math.max(1, Number(r.w));
        const h = Math.max(1, Number(r.h));
        for (let dy = 0; dy < h; dy++) {
          for (let dx = 0; dx < w; dx++) {
            const tx = sx + dx;
            const ty = sy + dy;
            if (tx < 8 && ty < 8) used[ty * 8 + tx] = 1;
          }
        }
      }
      const freeSlots: number[] = [];
      for (let i = 0; i < 64 && freeSlots.length < qty; i++) {
        if (!used[i]) freeSlots.push(FIRST_BAG_SLOT + i);
      }
      if (freeSlots.length < qty) {
        await client.query("ROLLBACK");
        return fail(409, `Espaço insuficiente na mochila de ${character.name} (precisa de ${qty} slots livres, há ${freeSlots.length}).`);
      }

      for (const slot of freeSlots) {
        await client.query(
          `INSERT INTO data."Item" ("Id", "ItemStorageId", "DefinitionId", "ItemSlot", "Durability", "Level", "HasSkill", "SocketCount", "PetExperience")
           VALUES (gen_random_uuid(), $1, $2, $3, 1, 0, false, 0, 0)`,
          [character.inv, defId, slot],
        );
      }
      const updated = await client.query(
        `UPDATE custom.account_jewel_bank SET ${col} = ${col} - $1, updated_at = now() WHERE account_id = $2 RETURNING bless, soul, chaos, life, creation, zen_escrow`,
        [qty, accountId],
      );
      await client.query("COMMIT");
      return {
        status: 200,
        body: { ok: true, message: `Sacado ${qty}x ${defInfo.label} para a mochila de ${character.name}.`, bank: rowToBank(updated.rows[0]) },
      };
    }
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
