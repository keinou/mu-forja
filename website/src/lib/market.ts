import { getPool } from "@/lib/db";
import { findCharacter } from "@/lib/customFeatures";

export type MarketListing = {
  id: number;
  seller: string;
  itemName: string;
  itemGroup: number;
  itemNumber: number;
  itemLevel: number;
  durability: number;
  hasSkill: boolean;
  hasLuck: boolean;
  optionLevel: number;
  excellentCount: number;
  isAncient: boolean;
  socketCount: number;
  optionsSummary: string;
  currency: string;
  price: number;
  createdAt: string;
  own: boolean;
};

export type JewelBank = {
  bless: number;
  soul: number;
  chaos: number;
  life: number;
  creation: number;
  zen: number;
};

type Row = {
  id: string;
  seller_account_id: string;
  seller_character_name: string;
  item_group: number;
  item_number: number;
  item_name: string;
  item_level: number;
  durability: number;
  has_skill: boolean;
  has_luck: boolean;
  option_level: number;
  excellent_count: number;
  is_ancient: boolean;
  socket_count: number;
  options_summary: string;
  currency: string;
  price: string;
  created_at: Date;
};

const CURRENCIES = ["zen", "bless", "soul", "chaos", "life", "creation"];

function column(currency: string): string {
  switch (currency) {
    case "bless":
    case "soul":
    case "chaos":
    case "life":
    case "creation":
      return currency;
    default:
      return "zen_escrow";
  }
}

function mapRow(r: Row, accountId: string | null): MarketListing {
  return {
    id: Number(r.id),
    seller: r.seller_character_name,
    itemName: r.item_name,
    itemGroup: r.item_group,
    itemNumber: r.item_number,
    itemLevel: r.item_level,
    durability: Number(r.durability),
    hasSkill: r.has_skill,
    hasLuck: r.has_luck,
    optionLevel: r.option_level,
    excellentCount: r.excellent_count,
    isAncient: r.is_ancient,
    socketCount: r.socket_count,
    optionsSummary: r.options_summary,
    currency: r.currency,
    price: Number(r.price),
    createdAt: new Date(r.created_at).toISOString(),
    own: accountId !== null && r.seller_account_id === accountId,
  };
}

const SELECT_LISTING = `SELECT id, seller_account_id, seller_character_name, item_group, item_number, item_name, item_level,
  durability, has_skill, has_luck, option_level, excellent_count, is_ancient, socket_count, options_summary,
  currency, price, created_at FROM custom.market_listing`;

export const MARKET_CATEGORIES = ["all", "weapon", "armor", "wing", "jewel", "other"] as const;
export type MarketCategory = (typeof MARKET_CATEGORIES)[number];

// Jewel of Chaos (12/15) and packed jewels in group 12.
const GROUP12_JEWELS = "15, 30, 31, 136, 137, 138, 139, 140, 141, 142, 143";
// Wings and capes in group 12.
const GROUP12_WINGS = "0, 1, 2, 3, 4, 5, 6, 36, 37, 38, 39, 40, 41, 42, 43, 49, 50, 130, 131, 132, 133, 134, 135";
// Jewels (and gemstone / refine stones) in group 14.
const GROUP14_JEWELS = "13, 14, 16, 22, 31, 41, 42, 43, 44";

const JEWEL_SQL = "((item_group = 12 AND item_number IN (" + GROUP12_JEWELS + ")) OR (item_group = 14 AND item_number IN (" + GROUP14_JEWELS + ")))";
const WING_SQL = "((item_group = 12 AND item_number IN (" + GROUP12_WINGS + ")) OR item_group = 13)";

function categorySql(category: string): string | null {
  switch (category) {
    case "weapon":
      return "item_group BETWEEN 0 AND 5";
    case "armor":
      return "item_group BETWEEN 6 AND 11";
    case "wing":
      return WING_SQL;
    case "jewel":
      return JEWEL_SQL;
    case "other":
      return "(item_group NOT BETWEEN 0 AND 11 AND NOT " + WING_SQL + " AND NOT " + JEWEL_SQL + ")";
    default:
      return null;
  }
}

export type MarketBagItem = {
  slot: number;
  name: string;
  level: number;
  group: number;
  number: number;
  optionsSummary: string;
};

const OPT_LUCK = "3e3e9be8-4e16-4f27-a7cf-986d48454d76";
const OPT_EXCELLENT = "6487c498-58e0-48e5-b409-35d7598313fc";
const OPT_NORMAL = "f193f91e-86d7-4456-add8-a3667e731303";
const OPT_HARMONY = "0ca234f0-4a0f-4fa1-8e07-cfb89c1ec94f";
const OPT_SOCKET = "aab309d3-cd97-4f77-ae1b-e9f904102502";

function cleanItemName(raw: string | null, level: number): string {
  if (!raw) return "Item";
  let name = raw.split("||")[0] ?? raw;
  if (name.includes(";")) {
    const tokens = name.split(";");
    if (tokens.length > level) name = tokens[level] ?? name;
  }
  return name.trim() || "Item";
}

/**
 * Tradable bag items (ItemSlot 12..75, bag slot = ItemSlot - 11 => 1..64) of a character,
 * so the desktop Market UI can offer one-click "/sell <slot> <price> <currency>".
 */
export async function bagItemsFor(characterName: string): Promise<MarketBagItem[]> {
  const pool = getPool();
  const items = await pool.query<{
    id: string; slot: number; level: number; skill: boolean; sockets: number; grp: number; num: number; name: string | null;
  }>(
    'SELECT i."Id" AS id, i."ItemSlot" AS slot, i."Level" AS level, i."HasSkill" AS skill, i."SocketCount" AS sockets,' +
    ' d."Group" AS grp, d."Number" AS num, d."Name" AS name' +
    ' FROM data."Character" c' +
    ' JOIN data."Item" i ON i."ItemStorageId" = c."InventoryId"' +
    ' JOIN config."ItemDefinition" d ON d."Id" = i."DefinitionId"' +
    ' WHERE lower(c."Name") = lower($1)' +
    ' AND i."ItemSlot" BETWEEN 12 AND 75' +
    ' AND d."IsTradable" = true' +
    ' AND d."IsQuestItem" = false' +
    ' ORDER BY i."ItemSlot"',
    [characterName],
  );
  if (items.rows.length === 0) return [];
  const ids = items.rows.map((r) => r.id);
  const opts = await pool.query<{ item: string; type: string | null; level: number; target: string | null }>(
    'SELECT l."ItemId" AS item, o."OptionTypeId" AS type, l."Level" AS level, split_part(ad."Designation", chr(124) || chr(124), 1) AS target' +
    ' FROM data."ItemOptionLink" l' +
    ' LEFT JOIN config."IncreasableItemOption" o ON o."Id" = l."ItemOptionId"' +
    ' LEFT JOIN config."PowerUpDefinition" pd ON pd."Id" = o."PowerUpDefinitionId"' +
    ' LEFT JOIN config."AttributeDefinition" ad ON ad."Id" = pd."TargetAttributeId"' +
    ' WHERE l."ItemId" = ANY($1::uuid[])' +
    ' ORDER BY l."Index", l."Id"',
    [ids],
  );
  const sets = await pool.query<{ item: string; disc: number; set_name: string | null }>(
    'SELECT s."ItemId" AS item, COALESCE(ios."AncientSetDiscriminator", 0) AS disc, split_part(g."Name", chr(124) || chr(124), 1) AS set_name' +
    ' FROM data."ItemItemOfItemSet" s' +
    ' LEFT JOIN config."ItemOfItemSet" ios ON ios."Id" = s."ItemOfItemSetId"' +
    ' LEFT JOIN config."ItemSetGroup" g ON g."Id" = ios."ItemSetGroupId"' +
    ' WHERE s."ItemId" = ANY($1::uuid[])',
    [ids],
  );

  return items.rows.map((it) => {
    const level = Number(it.level) || 0;
    const list = opts.rows.filter((o) => o.item === it.id);
    const ancient = sets.rows.filter((s) => s.item === it.id && Number(s.disc) !== 0);
    const excellent = list.filter((o) => o.type === OPT_EXCELLENT).length;
    const optionLevel = Math.max(0, ...list.filter((o) => o.type === OPT_NORMAL).map((o) => Number(o.level) || 0));
    const parts: string[] = [];
    if (excellent > 0) parts.push("Excellent x" + excellent);
    if (ancient.length > 0) {
      const setName = (ancient[0]?.set_name ?? "").trim();
      parts.push(setName ? "Ancient " + setName : "Ancient");
    }
    if (it.skill) parts.push("Skill");
    if (list.some((o) => o.type === OPT_LUCK)) parts.push("Luck");
    if (optionLevel > 0) parts.push("Option +" + optionLevel * 4);
    for (const h of list.filter((o) => o.type === OPT_HARMONY)) {
      parts.push("Harmony " + (h.target ?? "") + " +" + (Number(h.level) || 0));
    }
    const socketOpts = list.filter((o) => o.type === OPT_SOCKET).length;
    const sockets = Number(it.sockets) || 0;
    if (sockets > 0 || socketOpts > 0) parts.push("Sockets " + socketOpts + "/" + sockets);
    return {
      slot: Number(it.slot) - 11,
      name: cleanItemName(it.name, level),
      level,
      group: Number(it.grp),
      number: Number(it.num),
      optionsSummary: parts.length === 0 ? "Sem opções" : parts.join(", "),
    };
  });
}

export async function marketOverview(opts: {
  q?: string;
  currency?: string;
  excellent?: boolean;
  character?: string;
  category?: string;
  luck?: boolean;
  skill?: boolean;
  ancient?: boolean;
  includeBag?: boolean;
}) {
  const pool = getPool();
  const where: string[] = ["status = 'active'"];
  const params: unknown[] = [];
  if (opts.q) {
    params.push(`%${opts.q}%`);
    where.push(`(item_name ILIKE $${params.length} OR options_summary ILIKE $${params.length} OR seller_character_name ILIKE $${params.length})`);
  }
  if (opts.currency && CURRENCIES.includes(opts.currency)) {
    params.push(opts.currency);
    where.push(`currency = $${params.length}`);
  }
  if (opts.excellent) {
    where.push("excellent_count > 0");
  }
  const category = (opts.category ?? "all").toLowerCase();
  const catSql = categorySql(category);
  if (catSql) where.push(catSql);
  if (opts.luck) where.push("has_luck = true");
  if (opts.skill) where.push("has_skill = true");
  if (opts.ancient) where.push("is_ancient = true");

  let account: { name: string; accountId: string } | null = null;
  let missing = false;
  if (opts.character) {
    const c = await findCharacter(opts.character);
    if (c) account = { name: c.name, accountId: c.accountId };
    else missing = true;
  }

  const rows = await pool.query<Row>(
    `${SELECT_LISTING} WHERE ${where.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT 200`,
    params,
  );

  const result: Record<string, unknown> = {
    listings: rows.rows.map((r) => mapRow(r, account?.accountId ?? null)),
    count: rows.rows.length,
    character: account?.name ?? null,
    missing,
    filters: {
      category: (MARKET_CATEGORIES as readonly string[]).includes(category) ? category : "all",
      luck: Boolean(opts.luck),
      skill: Boolean(opts.skill),
      ancient: Boolean(opts.ancient),
      excellent: Boolean(opts.excellent),
    },
  };

  if (opts.includeBag && account) {
    result.bagItems = await bagItemsFor(account.name);
  }

  if (account) {
    await pool.query("INSERT INTO custom.account_jewel_bank (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING", [account.accountId]);
    const bank = await pool.query<{ bless: number; soul: number; chaos: number; life: number; creation: number; zen_escrow: string }>(
      "SELECT bless, soul, chaos, life, creation, zen_escrow FROM custom.account_jewel_bank WHERE account_id = $1",
      [account.accountId],
    );
    const b = bank.rows[0];
    result.jewelBank = {
      bless: b?.bless ?? 0,
      soul: b?.soul ?? 0,
      chaos: b?.chaos ?? 0,
      life: b?.life ?? 0,
      creation: b?.creation ?? 0,
      zen: Number(b?.zen_escrow ?? 0),
    } satisfies JewelBank;
    const pending = await pool.query<{ n: string }>(
      "SELECT count(*) AS n FROM custom.market_delivery WHERE recipient_account_id = $1 AND claimed_at IS NULL",
      [account.accountId],
    );
    result.pendingDeliveries = Number(pending.rows[0]?.n ?? 0);
    const own = await pool.query<Row>(
      `${SELECT_LISTING} WHERE status = 'active' AND seller_account_id = $1 ORDER BY created_at DESC`,
      [account.accountId],
    );
    result.ownListings = own.rows.map((r) => mapRow(r, account!.accountId));
  }
  return result;
}

export async function marketBuy(characterName: string, listingId: number): Promise<{ status: number; body: Record<string, unknown> }> {
  const character = await findCharacter(characterName);
  if (!character) return { status: 404, body: { ok: false, message: "Personagem não encontrado." } };
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const listing = await client.query<{ seller_account_id: string; currency: string; price: string; item_name: string; item_level: number; item_json: unknown }>(
      "SELECT seller_account_id, currency, price, item_name, item_level, item_json FROM custom.market_listing WHERE id = $1 AND status = 'active' FOR UPDATE",
      [listingId],
    );
    const l = listing.rows[0];
    if (!l) {
      await client.query("ROLLBACK");
      return { status: 409, body: { ok: false, message: `O anúncio #${listingId} não está mais disponível.` } };
    }
    if (l.seller_account_id === character.accountId) {
      await client.query("ROLLBACK");
      return { status: 400, body: { ok: false, message: "Você não pode comprar o seu próprio anúncio. Use Cancelar." } };
    }
    await client.query("INSERT INTO custom.account_jewel_bank (account_id) VALUES ($1), ($2) ON CONFLICT (account_id) DO NOTHING", [character.accountId, l.seller_account_id]);
    await client.query(
      "SELECT account_id FROM custom.account_jewel_bank WHERE account_id IN ($1, $2) ORDER BY account_id FOR UPDATE",
      [character.accountId, l.seller_account_id],
    );
    const col = column(l.currency);
    const debit = await client.query(
      `UPDATE custom.account_jewel_bank SET ${col} = ${col} - $1, updated_at = now() WHERE account_id = $2 AND ${col} >= $1`,
      [l.price, character.accountId],
    );
    if (debit.rowCount !== 1) {
      await client.query("ROLLBACK");
      return { status: 402, body: { ok: false, message: `Saldo insuficiente no Banco de Joias (${Number(l.price).toLocaleString("pt-BR")} ${l.currency}). Deposite no jogo com /jbank deposit.` } };
    }
    await client.query(
      `UPDATE custom.account_jewel_bank SET ${col} = ${col} + $1, updated_at = now() WHERE account_id = $2`,
      [l.price, l.seller_account_id],
    );
    const sold = await client.query(
      "UPDATE custom.market_listing SET status = 'sold', buyer_account_id = $1, buyer_character_name = $2, sold_at = now() WHERE id = $3 AND status = 'active'",
      [character.accountId, character.name, listingId],
    );
    if (sold.rowCount !== 1) {
      await client.query("ROLLBACK");
      return { status: 409, body: { ok: false, message: `O anúncio #${listingId} não está mais disponível.` } };
    }
    await client.query(
      "INSERT INTO custom.market_delivery (recipient_account_id, source_listing_id, reason, item_name, item_json) VALUES ($1, $2, 'purchase', $3, $4)",
      [character.accountId, listingId, l.item_name, JSON.stringify(l.item_json)],
    );
    await client.query("COMMIT");
    const label = l.item_level > 0 ? `${l.item_name} +${l.item_level}` : l.item_name;
    return { status: 200, body: { ok: true, message: `Compra concluída: ${label}. Use /market claim no jogo para receber o item.`, listingId } };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

export async function marketCancel(characterName: string, listingId: number): Promise<{ status: number; body: Record<string, unknown> }> {
  const character = await findCharacter(characterName);
  if (!character) return { status: 404, body: { ok: false, message: "Personagem não encontrado." } };
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const listing = await client.query<{ item_name: string; item_json: unknown }>(
      "SELECT item_name, item_json FROM custom.market_listing WHERE id = $1 AND seller_account_id = $2 AND status = 'active' FOR UPDATE",
      [listingId, character.accountId],
    );
    const l = listing.rows[0];
    if (!l) {
      await client.query("ROLLBACK");
      return { status: 409, body: { ok: false, message: `O anúncio #${listingId} não é da sua conta ou não está ativo.` } };
    }
    await client.query("UPDATE custom.market_listing SET status = 'cancelled' WHERE id = $1 AND status = 'active'", [listingId]);
    await client.query(
      "INSERT INTO custom.market_delivery (recipient_account_id, source_listing_id, reason, item_name, item_json) VALUES ($1, $2, 'cancel', $3, $4)",
      [character.accountId, listingId, l.item_name, JSON.stringify(l.item_json)],
    );
    await client.query("COMMIT");
    return { status: 200, body: { ok: true, message: `Anúncio #${listingId} cancelado. Use /market claim no jogo para receber ${l.item_name} de volta.`, listingId } };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Banco de Joias + entregas + anúncios próprios direto pelo id da conta (sessão do site, conta sem personagens). */
export async function jewelBankForAccountOnly(accountId: string) {
  const pool = getPool();
  await pool.query("INSERT INTO custom.account_jewel_bank (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING", [accountId]);
  const bank = await pool.query<{ bless: number; soul: number; chaos: number; life: number; creation: number; zen_escrow: string }>(
    "SELECT bless, soul, chaos, life, creation, zen_escrow FROM custom.account_jewel_bank WHERE account_id = $1",
    [accountId],
  );
  const b = bank.rows[0];
  const pending = await pool.query<{ n: string }>(
    "SELECT count(*) AS n FROM custom.market_delivery WHERE recipient_account_id = $1 AND claimed_at IS NULL",
    [accountId],
  );
  const own = await pool.query<Row>(
    `${SELECT_LISTING} WHERE status = 'active' AND seller_account_id = $1 ORDER BY created_at DESC`,
    [accountId],
  );
  return {
    jewelBank: {
      bless: b?.bless ?? 0,
      soul: b?.soul ?? 0,
      chaos: b?.chaos ?? 0,
      life: b?.life ?? 0,
      creation: b?.creation ?? 0,
      zen: Number(b?.zen_escrow ?? 0),
    } satisfies JewelBank,
    pendingDeliveries: Number(pending.rows[0]?.n ?? 0),
    ownListings: own.rows.map((r) => mapRow(r, accountId)),
  };
}
