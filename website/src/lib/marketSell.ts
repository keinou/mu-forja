import type { PoolClient } from "pg";
import { getPool } from "@/lib/db";
import { isCharacterOnline } from "@/lib/account";

export const SELL_CURRENCIES = ["zen", "bless", "soul", "chaos", "life", "creation"] as const;
const MAX_PRICE = 2_000_000_000_000;
/** InventoryConstants: bag starts at 12; personal store starts at 12 + 64 + 128 = 204. */
const FIRST_BAG_SLOT = 12;
const FIRST_STORE_SLOT = 204;

const OPT_LUCK = "3e3e9be8-4e16-4f27-a7cf-986d48454d76";
const OPT_EXCELLENT = "6487c498-58e0-48e5-b409-35d7598313fc";
const OPT_NORMAL = "f193f91e-86d7-4456-add8-a3667e731303";
const OPT_HARMONY = "0ca234f0-4a0f-4fa1-8e07-cfb89c1ec94f";
const OPT_SOCKET = "aab309d3-cd97-4f77-ae1b-e9f904102502";

type Result = { status: number; body: Record<string, unknown> };

function fail(status: number, message: string): Result {
  return { status, body: { ok: false, message } };
}

function cleanName(raw: string | null, level: number): string {
  if (!raw) return "Item";
  let name = raw.split("||")[0] ?? raw;
  if (name.includes(";")) {
    const tokens = name.split(";");
    if (tokens.length > level) name = tokens[level] ?? name;
  }
  name = name.trim();
  return name || "Item";
}

/** System.Text.Json writes UTC DateTime as 2026-01-02T03:04:05.1234567Z (fraction trimmed when zero). */
function jsonDate(d: Date | null): string | null {
  if (!d) return null;
  return d.toISOString().replace(/\.000Z$/, "Z");
}

type OptRow = {
  item_option_id: string | null;
  option_type_id: string | null;
  option_number: number | null;
  level: number;
  index: number;
  target: string | null;
};

/**
 * Lists an inventory item on the marketplace from the website.
 * Mirrors OpenMU MarketplaceService.SellAsync + MarketplaceItemCodec (camelCase snapshot),
 * so /market claim restores the item exactly.
 */
export async function marketSellFromSite(
  accountId: string,
  input: { characterName: string; itemId: string; currency: string; price: number },
): Promise<Result> {
  const pool = getPool();
  const found = await pool.query<{ id: string; name: string; inv: string }>(
    `SELECT "Id" AS id, "Name" AS name, "InventoryId" AS inv FROM data."Character"
     WHERE lower("Name") = lower($1) AND "AccountId" = $2`,
    [input.characterName, accountId],
  );
  const character = found.rows[0];
  if (!character) {
    const exists = await pool.query(`SELECT 1 FROM data."Character" WHERE lower("Name") = lower($1)`, [input.characterName]);
    return exists.rowCount ? fail(403, "Esse personagem não pertence à sua conta.") : fail(404, "Personagem não encontrado.");
  }
  if (!character.inv) return fail(404, "Inventário do personagem não encontrado.");

  if (await isCharacterOnline(character.name)) {
    return fail(409, character.name + " está online no jogo. Saia até a tela de login para anunciar pelo site, ou use /sell no jogo.");
  }

  const client: PoolClient = await pool.connect();
  try {
    await client.query("BEGIN");
    // Lock the character row so two concurrent site requests cannot race on the same inventory.
    await client.query(`SELECT "Id" FROM data."Character" WHERE "Id" = $1 FOR UPDATE`, [character.id]);

    const itemRes = await client.query<{
      id: string;
      storage: string;
      slot: number;
      level: number;
      durability: number;
      skill: boolean;
      sockets: number;
      pet_exp: number;
      expires: Date | null;
      def_id: string;
      grp: number;
      num: number;
      name: string | null;
      tradable: boolean;
      quest: boolean;
    }>(
      `SELECT i."Id" AS id, i."ItemStorageId" AS storage, i."ItemSlot" AS slot, i."Level" AS level, i."Durability" AS durability,
              i."HasSkill" AS skill, i."SocketCount" AS sockets, i."PetExperience" AS pet_exp, i."ExpiresAt" AS expires,
              d."Id" AS def_id, d."Group" AS grp, d."Number" AS num, d."Name" AS name, d."IsTradable" AS tradable, d."IsQuestItem" AS quest
       FROM data."Item" i
       JOIN config."ItemDefinition" d ON d."Id" = i."DefinitionId"
       WHERE i."Id" = $1
       FOR UPDATE OF i`,
      [input.itemId],
    );
    const item = itemRes.rows[0];
    if (!item) {
      await client.query("ROLLBACK");
      return fail(404, "Item não encontrado. Ele pode já ter sido anunciado.");
    }
    if (item.storage !== character.inv) {
      await client.query("ROLLBACK");
      const mine = await client.query(
        `SELECT 1 FROM data."Character" WHERE "AccountId" = $1 AND "InventoryId" = $2`,
        [accountId, item.storage],
      );
      return mine.rowCount
        ? fail(400, "Esse item está em outro personagem da sua conta. Selecione o personagem dono do item.")
        : fail(403, "Esse item não pertence à sua conta.");
    }
    const slot = Number(item.slot);
    if (slot < FIRST_BAG_SLOT) {
      await client.query("ROLLBACK");
      return fail(400, "Itens equipados não podem ser vendidos. Coloque o item na mochila.");
    }
    if (slot >= FIRST_STORE_SLOT) {
      await client.query("ROLLBACK");
      return fail(400, "Itens da loja pessoal não podem ser anunciados pelo site.");
    }
    if (item.quest) {
      await client.query("ROLLBACK");
      return fail(400, "Itens de quest não podem ser vendidos no mercado.");
    }
    if (!item.tradable) {
      await client.query("ROLLBACK");
      return fail(400, "Este item não pode ser negociado.");
    }

    const opts = await client.query<OptRow>(
      `SELECT l."ItemOptionId" AS item_option_id, o."OptionTypeId" AS option_type_id, o."Number" AS option_number,
              l."Level" AS level, l."Index" AS index, split_part(ad."Designation", '||', 1) AS target
       FROM data."ItemOptionLink" l
       LEFT JOIN config."IncreasableItemOption" o ON o."Id" = l."ItemOptionId"
       LEFT JOIN config."PowerUpDefinition" pd ON pd."Id" = o."PowerUpDefinitionId"
       LEFT JOIN config."AttributeDefinition" ad ON ad."Id" = pd."TargetAttributeId"
       WHERE l."ItemId" = $1
       ORDER BY l."Index", l."Id"`,
      [item.id],
    );
    const sets = await client.query<{ set_id: string; disc: number; set_name: string | null }>(
      `SELECT s."ItemOfItemSetId" AS set_id, COALESCE(ios."AncientSetDiscriminator", 0) AS disc, split_part(g."Name", '||', 1) AS set_name
       FROM data."ItemItemOfItemSet" s
       LEFT JOIN config."ItemOfItemSet" ios ON ios."Id" = s."ItemOfItemSetId"
       LEFT JOIN config."ItemSetGroup" g ON g."Id" = ios."ItemSetGroupId"
       WHERE s."ItemId" = $1
       ORDER BY s."ItemOfItemSetId"`,
      [item.id],
    );

    const level = Number(item.level) || 0;
    const snapshot = {
      definitionId: item.def_id,
      group: Number(item.grp),
      number: Number(item.num),
      level,
      durability: Number(item.durability),
      hasSkill: Boolean(item.skill),
      socketCount: Number(item.sockets) || 0,
      petExperience: Number(item.pet_exp) || 0,
      expiresAt: jsonDate(item.expires ? new Date(item.expires) : null),
      options: opts.rows.map((o) => ({
        itemOptionId: o.item_option_id ?? "00000000-0000-0000-0000-000000000000",
        optionTypeId: o.option_type_id ?? "00000000-0000-0000-0000-000000000000",
        optionNumber: Number(o.option_number) || 0,
        level: Number(o.level) || 0,
        index: Number(o.index) || 0,
      })),
      setGroups: sets.rows.map((s) => ({
        itemOfItemSetId: s.set_id,
        ancientSetDiscriminator: Number(s.disc) || 0,
      })),
    };

    const hasLuck = opts.rows.some((o) => o.option_type_id === OPT_LUCK);
    const excellent = opts.rows.filter((o) => o.option_type_id === OPT_EXCELLENT).length;
    const optionLevel = Math.max(0, ...opts.rows.filter((o) => o.option_type_id === OPT_NORMAL).map((o) => Number(o.level) || 0));
    const ancientSets = sets.rows.filter((s) => Number(s.disc) !== 0);
    const parts: string[] = [];
    if (excellent > 0) parts.push("Excellent x" + excellent);
    if (ancientSets.length > 0) {
      const setName = (ancientSets[0]?.set_name ?? "").trim();
      parts.push(setName ? "Ancient " + setName : "Ancient");
    }
    if (item.skill) parts.push("Skill");
    if (hasLuck) parts.push("Luck");
    if (optionLevel > 0) parts.push("Option +" + optionLevel * 4);
    for (const h of opts.rows.filter((o) => o.option_type_id === OPT_HARMONY)) {
      parts.push("Harmony " + (h.target ?? "") + " +" + (Number(h.level) || 0));
    }
    const socketOpts = opts.rows.filter((o) => o.option_type_id === OPT_SOCKET).length;
    if (snapshot.socketCount > 0 || socketOpts > 0) parts.push("Sockets " + socketOpts + "/" + snapshot.socketCount);
    const summary = parts.length === 0 ? "Sem opções" : parts.join(", ");
    const name = cleanName(item.name, level);

    const inserted = await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO custom.market_listing
         (seller_account_id, seller_character_name, item_group, item_number, item_name, item_level, durability,
          has_skill, has_luck, option_level, excellent_count, is_ancient, socket_count, options_summary, item_json,
          currency, price, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17, 'active')
       RETURNING id, created_at`,
      [
        accountId,
        character.name,
        snapshot.group,
        snapshot.number,
        name,
        level,
        snapshot.durability,
        snapshot.hasSkill,
        hasLuck,
        Math.min(optionLevel, 32767),
        excellent,
        ancientSets.length > 0,
        Math.min(Math.max(snapshot.socketCount, 0), 32767),
        summary,
        JSON.stringify(snapshot),
        input.currency,
        input.price,
      ],
    );

    await client.query(`DELETE FROM data."ItemOptionLink" WHERE "ItemId" = $1`, [item.id]);
    await client.query(`DELETE FROM data."ItemItemOfItemSet" WHERE "ItemId" = $1`, [item.id]);
    const del = await client.query(`DELETE FROM data."Item" WHERE "Id" = $1 AND "ItemStorageId" = $2`, [item.id, character.inv]);
    if (del.rowCount !== 1) {
      await client.query("ROLLBACK");
      return fail(409, "O item mudou durante o anúncio. Atualize a página e tente de novo.");
    }
    await client.query("COMMIT");

    const row = inserted.rows[0]!;
    const label = level > 0 ? name + " +" + level : name;
    return {
      status: 201,
      body: {
        ok: true,
        message: "Anúncio #" + row.id + ": " + label + " por " + input.price.toLocaleString("pt-BR") + " " + input.currency + ". O item saiu da mochila e ficou em custódia.",
        listing: {
          id: Number(row.id),
          seller: character.name,
          itemName: name,
          itemGroup: snapshot.group,
          itemNumber: snapshot.number,
          itemLevel: level,
          durability: snapshot.durability,
          hasSkill: snapshot.hasSkill,
          hasLuck,
          optionLevel,
          excellentCount: excellent,
          isAncient: ancientSets.length > 0,
          socketCount: snapshot.socketCount,
          optionsSummary: summary,
          currency: input.currency,
          price: input.price,
          createdAt: new Date(row.created_at).toISOString(),
          own: true,
        },
      },
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

export function parseSellInput(body: Record<string, unknown>): { ok: true; value: { characterName: string; itemId: string; currency: string; price: number } } | { ok: false; message: string } {
  const characterName = typeof body.characterName === "string" ? body.characterName.trim() : "";
  const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";
  const currency = typeof body.currency === "string" ? body.currency.trim().toLowerCase() : "";
  const price = typeof body.price === "number" ? body.price : typeof body.price === "string" && body.price.trim() !== "" ? Number(body.price) : NaN;
  if (!characterName) return { ok: false, message: "Informe o personagem." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId)) return { ok: false, message: "Item inválido." };
  if (!(SELL_CURRENCIES as readonly string[]).includes(currency)) return { ok: false, message: "Moeda inválida. Use zen, bless, soul, chaos, life ou creation." };
  if (!Number.isSafeInteger(price) || price <= 0) return { ok: false, message: "O preço precisa ser um número inteiro maior que zero." };
  if (price > MAX_PRICE) return { ok: false, message: "Preço alto demais." };
  return { ok: true, value: { characterName, itemId, currency, price } };
}
