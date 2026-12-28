import { getPool } from "@/lib/db";

export const STAT_IDS = {
  str: "123282fe-fead-448e-ad2c-baece939b4b1",
  agi: "1ae9c014-e3cd-4703-bd05-1b65f5f94ceb",
  vit: "6ca5c3a6-b109-45a5-87a7-fdcb107b4982",
  ene: "01b0ef28-f7a0-46b5-97ba-2b624a54cd75",
  cmd: "6af2c9df-3ae4-4721-8462-9a8ec7f56fe4",
  level: "560931ad-0901-4342-b7f4-fd2e2fcc0563",
  master: "70cd8c10-391a-4c51-9aa4-a854600e3a9f",
  resets: "89a891a7-f9f9-4ab5-af36-12056e53a5f7",
} as const;

export const PK_CLEAR_COST = 500_000;

const OPT_LUCK = "3e3e9be8-4e16-4f27-a7cf-986d48454d76";
const OPT_EXCELLENT = "6487c498-58e0-48e5-b409-35d7598313fc";
const OPT_ANCIENT = "436d820f-6d50-429d-af63-bb0f59567dd1";
const OPT_ANCIENT_BONUS = "5e2c10ef-e580-48d5-a48b-0ffcd0678966";
const OPT_NORMAL = "f193f91e-86d7-4456-add8-a3667e731303";
const OPT_SOCKET = "aab309d3-cd97-4f77-ae1b-e9f904102502";

export const EQUIP_SLOTS: { slot: number; label: string }[] = [
  { slot: 0, label: "Mão esquerda" },
  { slot: 1, label: "Mão direita" },
  { slot: 2, label: "Elmo" },
  { slot: 3, label: "Armadura" },
  { slot: 4, label: "Calça" },
  { slot: 5, label: "Luvas" },
  { slot: 6, label: "Botas" },
  { slot: 7, label: "Asas" },
  { slot: 8, label: "Pet" },
  { slot: 9, label: "Pendant" },
  { slot: 10, label: "Anel 1" },
  { slot: 11, label: "Anel 2" },
];

export type EquippedItem = {
  /** Id do item no banco (data."Item"), usado para anunciar pelo site. */
  id: string;
  slot: number;
  slotLabel: string;
  name: string;
  level: number;
  skill: boolean;
  luck: boolean;
  optionLevel: number;
  excellentCount: number;
  ancient: boolean;
  sockets: number;
  group: number;
  number: number;
  width: number;
  height: number;
  durability: number;
  maxDurability: number;
  lines: { text: string; kind: string }[];
};

export type AccountCharacter = {
  id: string;
  name: string;
  slot: number;
  className: string;
  family: string;
  level: number;
  masterLevel: number;
  resets: number;
  experience: number;
  levelUpPoints: number;
  zen: number;
  map: string;
  pkState: "Hero" | "Normal" | "Outlaw";
  pkCount: number;
  isDL: boolean;
  stats: { str: number; agi: number; vit: number; ene: number; cmd: number };
  equipment: EquippedItem[];
  inventory: EquippedItem[];
};

export type JewelBank = { bless: number; soul: number; chaos: number; life: number; creation: number; zen: number };

export type AccountSummary = {
  id: string;
  loginName: string;
  email: string | null;
  registrationDate: string | null;
  vipTier: number;
  vipTierName: string;
  vipExpiresAt: string | null;
  jewelBank: JewelBank;
  pendingDeliveries: number;
  characters: { id: string; name: string; className: string; level: number; resets: number }[];
};

const VIP_NAMES = ["Free", "VIP"];

function clean(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.split("||")[0]?.trim() || raw;
}

function familyOf(cls: string): string {
  if (/Wizard|Soul Master|Grand Master/.test(cls)) return "dw";
  if (/Knight|Blade/.test(cls)) return "dk";
  if (/Elf/.test(cls)) return "elf";
  if (/Gladiator|Duel Master/.test(cls)) return "mg";
  if (/Lord/.test(cls)) return "dl";
  if (/Summoner|Dimension/.test(cls)) return "sum";
  if (/Rage|Fist/.test(cls)) return "rf";
  return "other";
}

function pkLabel(state: number, kills: number): "Hero" | "Normal" | "Outlaw" {
  if (state >= 4 || kills > 0) return "Outlaw";
  if (state === 1 || state === 2) return "Hero";
  return "Normal";
}

export async function jewelBankFor(accountId: string): Promise<JewelBank> {
  const pool = getPool();
  await pool.query("INSERT INTO custom.account_jewel_bank (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING", [accountId]);
  const { rows } = await pool.query(
    "SELECT bless, soul, chaos, life, creation, zen_escrow FROM custom.account_jewel_bank WHERE account_id = $1",
    [accountId],
  );
  const b = rows[0];
  return {
    bless: Number(b?.bless ?? 0),
    soul: Number(b?.soul ?? 0),
    chaos: Number(b?.chaos ?? 0),
    life: Number(b?.life ?? 0),
    creation: Number(b?.creation ?? 0),
    zen: Number(b?.zen_escrow ?? 0),
  };
}

export async function vipForAccount(accountId: string): Promise<{ tier: number; name: string; expiresAt: string | null }> {
  const { rows } = await getPool().query<{ tier: number; expires_at: Date | null }>(
    "SELECT tier, expires_at FROM custom.account_vip WHERE account_id = $1",
    [accountId],
  );
  const row = rows[0];
  const expires = row?.expires_at ? new Date(row.expires_at) : null;
  const expired = Boolean(expires && expires.getTime() <= Date.now());
  const rawTier = row && !expired ? Number(row.tier) : 0;
  const tier = rawTier >= 1 ? 1 : 0;
  return { tier, name: VIP_NAMES[tier] ?? "Free", expiresAt: expires ? expires.toISOString() : null };
}

export async function pendingDeliveriesFor(accountId: string): Promise<number> {
  const { rows } = await getPool().query<{ n: string }>(
    "SELECT count(*) AS n FROM custom.market_delivery WHERE recipient_account_id = $1 AND claimed_at IS NULL",
    [accountId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function charactersOfAccount(accountId: string): Promise<{ id: string; name: string; className: string; level: number; resets: number }[]> {
  const { rows } = await getPool().query(
    `SELECT c."Id" AS id, c."Name" AS name, cc."Name" AS cls,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $2::uuid THEN sa."Value" END), 1) AS level,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $3::uuid THEN sa."Value" END), 0) AS resets
     FROM data."Character" c
     LEFT JOIN config."CharacterClass" cc ON cc."Id" = c."CharacterClassId"
     LEFT JOIN data."StatAttribute" sa ON sa."CharacterId" = c."Id"
     WHERE c."AccountId" = $1
     GROUP BY c."Id", c."Name", cc."Name", c."CharacterSlot"
     ORDER BY c."CharacterSlot", c."Name"`,
    [accountId, STAT_IDS.level, STAT_IDS.resets],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    className: clean(r.cls) || "Desconhecida",
    level: Math.floor(Number(r.level)),
    resets: Math.floor(Number(r.resets)),
  }));
}

export async function accountSummary(accountId: string): Promise<AccountSummary | null> {
  const { rows } = await getPool().query(
    `SELECT "Id" AS id, "LoginName" AS login, "EMail" AS email, "RegistrationDate" AS reg
     FROM data."Account" WHERE "Id" = $1`,
    [accountId],
  );
  const a = rows[0];
  if (!a) return null;
  const [vip, bank, pending, chars] = await Promise.all([
    vipForAccount(accountId),
    jewelBankFor(accountId),
    pendingDeliveriesFor(accountId),
    charactersOfAccount(accountId),
  ]);
  return {
    id: a.id,
    loginName: a.login,
    email: a.email ?? null,
    registrationDate: a.reg ? new Date(a.reg).toISOString() : null,
    vipTier: vip.tier,
    vipTierName: vip.name,
    vipExpiresAt: vip.expiresAt,
    jewelBank: bank,
    pendingDeliveries: pending,
    characters: chars,
  };
}


type OptRow = { type: string; level: number; number: number; target: string | null; otype: string | null };

const targetPt: Record<string, string> = {
  "Mana recover after Monster kill, multiplier of max mana": "Recupera mana ao matar monstro",
  "Money Drop Amount Rate": "Aumenta o Zen obtido",
  "Defense Rate (PvM)": "Taxa de defesa",
  "Health recover after Monster kill, multiplier of max health": "Recupera vida ao matar monstro",
  "Attack Speed Any": "Velocidade de ataque",
  "Damage Reflection": "Reflete dano",
  "Armor Damage Decrease": "Reduz dano recebido",
  "Physical Base Damage Increase": "Aumenta dano físico",
  "Wizardry Base Damage Increase": "Aumenta dano mágico",
  "Maximum Mana": "Mana máxima",
  "Physical Base Damage (min and max)": "Dano físico",
  "Wizardry Base Damage (min and max)": "Dano mágico",
  "Excellent Damage Chance": "Chance de dano excellent",
  "Maximum Health": "Vida máxima",
  "Health Recovery Multiplier": "Recuperação de vida",
  "Base Defense": "Defesa",
  "Maximum Ability": "AG máxima",
  "Base Damage Bonus (physical and wizardry, min and max)": "Dano adicional",
  "Curse Base Damage (min and max)": "Dano de maldição",
  "Excellent Damage Bonus": "Bônus de dano excellent",
  "Total Agility": "Agilidade",
  "Total Energy": "Energia",
  "Total Strength": "Força",
  "Total Vitality": "Vitalidade",
  "Attack Damage Increase Multiplier": "Aumenta dano de ataque",
  "Damage Receive Multiplier": "Reduz dano recebido",
  "Defense Ignore Chance": "Ignora defesa",
  "Chance to fully reflect damage when getting hit": "Reflete todo o dano ao ser atingido",
  "Chance to fully recover health when getting hit": "Recupera toda a vida ao ser atingido",
  "Chance to fully recover mana when getting hit": "Recupera toda a mana ao ser atingido",
  "Critical Damage Chance": "Chance de dano crítico",
};

function optionLine(o: OptRow): { text: string; kind: string } | null {
  const target = o.target ? (targetPt[o.target] ?? o.target) : "";
  if (o.type === OPT_LUCK) return null;
  if (o.type === OPT_NORMAL) {
    const value = (Number(o.level) || 0) * 4;
    return { text: (target || "Opção adicional") + (value ? " +" + value : ""), kind: "option" };
  }
  if (o.type === OPT_EXCELLENT) return { text: target || "Opção excellent", kind: "excellent" };
  if (o.type === OPT_ANCIENT || o.type === OPT_ANCIENT_BONUS) {
    const lvl = Number(o.level) || 0;
    return { text: "Ancient" + (target ? ": " + target : "") + (lvl ? " +" + lvl : ""), kind: "ancient" };
  }
  if (o.type === OPT_SOCKET) return { text: "Socket" + (target ? ": " + target : "") + (o.level ? " (Nv " + o.level + ")" : ""), kind: "socket" };
  const label = o.otype || "Opção";
  return { text: label + (target ? ": " + target : ""), kind: "option" };
}

function toItem(it: Record<string, unknown>, list: OptRow[], slot: number): EquippedItem {
  const lines = list.map(optionLine).filter((l): l is { text: string; kind: string } => l !== null);
  return {
    id: String(it.id),
    slot,
    slotLabel: EQUIP_SLOTS.find((s) => s.slot === slot)?.label ?? (slot >= 12 && slot <= 75 ? "Slot " + (slot - 11) : "Slot " + slot),
    name: clean(it.name as string),
    level: Number(it.level) || 0,
    skill: Boolean(it.skill),
    luck: list.some((o) => o.type === OPT_LUCK),
    optionLevel: Math.max(0, ...list.filter((o) => o.type === OPT_NORMAL).map((o) => Number(o.level) || 0)),
    excellentCount: list.filter((o) => o.type === OPT_EXCELLENT).length,
    ancient: list.some((o) => o.type === OPT_ANCIENT || o.type === OPT_ANCIENT_BONUS),
    sockets: Math.max(Number(it.sockets) || 0, list.filter((o) => o.type === OPT_SOCKET).length),
    group: Number(it.grp),
    number: Number(it.num),
    width: Math.max(1, Number(it.w) || 1),
    height: Math.max(1, Number(it.h) || 1),
    durability: Number(it.dura) || 0,
    maxDurability: Number(it.maxdura) || 0,
    lines,
  };
}

export async function accountCharactersDetailed(accountId: string): Promise<AccountCharacter[]> {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT c."Id" AS id, c."Name" AS name, c."CharacterSlot" AS slot, c."Experience" AS exp,
            c."LevelUpPoints" AS lup, c."State" AS state, c."PlayerKillCount" AS pk, c."InventoryId" AS inv,
            cc."Name" AS cls, m."Name" AS map, COALESCE(s."Money", 0) AS zen,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $2::uuid THEN sa."Value" END), 1) AS level,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $3::uuid THEN sa."Value" END), 0) AS master,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $4::uuid THEN sa."Value" END), 0) AS resets,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $5::uuid THEN sa."Value" END), 0) AS str,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $6::uuid THEN sa."Value" END), 0) AS agi,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $7::uuid THEN sa."Value" END), 0) AS vit,
            COALESCE(MAX(CASE WHEN sa."DefinitionId" = $8::uuid THEN sa."Value" END), 0) AS ene,
            MAX(CASE WHEN sa."DefinitionId" = $9::uuid THEN sa."Value" END) AS cmd
     FROM data."Character" c
     LEFT JOIN config."CharacterClass" cc ON cc."Id" = c."CharacterClassId"
     LEFT JOIN config."GameMapDefinition" m ON m."Id" = c."CurrentMapId"
     LEFT JOIN data."ItemStorage" s ON s."Id" = c."InventoryId"
     LEFT JOIN data."StatAttribute" sa ON sa."CharacterId" = c."Id"
     WHERE c."AccountId" = $1
     GROUP BY c."Id", cc."Name", m."Name", s."Money"
     ORDER BY c."CharacterSlot", c."Name"`,
    [accountId, STAT_IDS.level, STAT_IDS.master, STAT_IDS.resets, STAT_IDS.str, STAT_IDS.agi, STAT_IDS.vit, STAT_IDS.ene, STAT_IDS.cmd],
  );

  const invIds = rows.map((r) => r.inv).filter(Boolean);
  const items = invIds.length
    ? await pool.query(
        `SELECT i."Id" AS id, i."ItemStorageId" AS inv, i."ItemSlot" AS slot, i."Level" AS level, i."HasSkill" AS skill,
                i."SocketCount" AS sockets, i."Durability" AS dura, d."Durability" AS maxdura,
                d."Name" AS name, d."Group" AS grp, d."Number" AS num, d."Width" AS w, d."Height" AS h
         FROM data."Item" i
         JOIN config."ItemDefinition" d ON d."Id" = i."DefinitionId"
         WHERE i."ItemStorageId" = ANY($1::uuid[])
         ORDER BY i."ItemSlot"`,
        [invIds],
      )
    : { rows: [] as Record<string, unknown>[] };

  const itemIds = items.rows.map((r) => r.id as string);
  const opts = itemIds.length
    ? await pool.query<{ item: string; type: string; level: number; number: number; target: string | null; otype: string | null }>(
        `SELECT l."ItemId" AS item, o."OptionTypeId" AS type, l."Level" AS level, o."Number" AS number,
                split_part(ad."Designation", '||', 1) AS target, split_part(ot."Name", '||', 1) AS otype
         FROM data."ItemOptionLink" l
         JOIN config."IncreasableItemOption" o ON o."Id" = l."ItemOptionId"
         LEFT JOIN config."ItemOptionType" ot ON ot."Id" = o."OptionTypeId"
         LEFT JOIN config."PowerUpDefinition" pd ON pd."Id" = o."PowerUpDefinitionId"
         LEFT JOIN config."AttributeDefinition" ad ON ad."Id" = pd."TargetAttributeId"
         WHERE l."ItemId" = ANY($1::uuid[])`,
        [itemIds],
      )
    : { rows: [] as { item: string; type: string; level: number; number: number; target: string | null; otype: string | null }[] };

  const optsByItem = new Map<string, OptRow[]>();
  for (const o of opts.rows) {
    const list = optsByItem.get(o.item) ?? [];
    list.push({ type: o.type, level: Number(o.level), number: Number(o.number), target: o.target, otype: o.otype });
    optsByItem.set(o.item, list);
  }

  const equipByInv = new Map<string, EquippedItem[]>();
  const bagByInv = new Map<string, EquippedItem[]>();
  for (const it of items.rows) {
    const list = optsByItem.get(it.id as string) ?? [];
    const slot = Number(it.slot);
    const eq = toItem(it, list, slot);
    const inv = it.inv as string;
    const target = slot <= 11 ? equipByInv : bagByInv;
    const arr = target.get(inv) ?? [];
    arr.push(eq);
    target.set(inv, arr);
  }

  return rows.map((r) => {
    const className = clean(r.cls) || "Desconhecida";
    const family = familyOf(className);
    return {
      id: r.id,
      name: r.name,
      slot: Number(r.slot),
      className,
      family,
      level: Math.floor(Number(r.level)),
      masterLevel: Math.floor(Number(r.master)),
      resets: Math.floor(Number(r.resets)),
      experience: Number(r.exp) || 0,
      levelUpPoints: Number(r.lup) || 0,
      zen: Number(r.zen) || 0,
      map: clean(r.map) || "—",
      pkState: pkLabel(Number(r.state), Number(r.pk) || 0),
      pkCount: Number(r.pk) || 0,
      isDL: family === "dl" || r.cmd !== null,
      stats: {
        str: Math.floor(Number(r.str)),
        agi: Math.floor(Number(r.agi)),
        vit: Math.floor(Number(r.vit)),
        ene: Math.floor(Number(r.ene)),
        cmd: r.cmd === null ? 0 : Math.floor(Number(r.cmd)),
      },
      equipment: equipByInv.get(r.inv) ?? [],
      inventory: bagByInv.get(r.inv) ?? [],
    };
  });
}

/** Lista entregas pendentes do marketplace da conta. */
export async function deliveriesOfAccount(accountId: string) {
  const { rows } = await getPool().query(
    `SELECT id, reason, item_name, created_at FROM custom.market_delivery
     WHERE recipient_account_id = $1 AND claimed_at IS NULL ORDER BY created_at DESC`,
    [accountId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    reason: String(r.reason),
    itemName: String(r.item_name),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/** Retorna a lista de personagens online no servidor (via painel admin do OpenMU). */
export async function onlineCharacters(): Promise<string[] | null> {
  const base = process.env.OPENMU_ADMIN_URL ?? "http://localhost";
  try {
    const res = await fetch(`${base}/api/status`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { playersList?: string[] };
    return Array.isArray(data.playersList) ? data.playersList : [];
  } catch {
    return null;
  }
}

export async function isCharacterOnline(name: string): Promise<boolean> {
  const list = await onlineCharacters();
  if (!list) return false;
  return list.some((n) => n.toLowerCase() === name.toLowerCase());
}

/** Personagem pertencente à conta (por id ou nome). */
export async function ownedCharacter(accountId: string, ref: { id?: string; name?: string }) {
  const pool = getPool();
  if (ref.id) {
    const { rows } = await pool.query(
      `SELECT "Id" AS id, "Name" AS name, "AccountId" AS account_id, "CharacterClassId" AS class_id, "InventoryId" AS inv, "State" AS state, "PlayerKillCount" AS pk, "LevelUpPoints" AS lup
       FROM data."Character" WHERE "Id" = $1 AND "AccountId" = $2`,
      [ref.id, accountId],
    );
    return rows[0] ?? null;
  }
  if (ref.name) {
    const { rows } = await pool.query(
      `SELECT "Id" AS id, "Name" AS name, "AccountId" AS account_id, "CharacterClassId" AS class_id, "InventoryId" AS inv, "State" AS state, "PlayerKillCount" AS pk, "LevelUpPoints" AS lup
       FROM data."Character" WHERE lower("Name") = lower($1) AND "AccountId" = $2`,
      [ref.name, accountId],
    );
    return rows[0] ?? null;
  }
  return null;
}

/** Um personagem qualquer da conta (para operações por conta, como comprar no mercado). */
export async function anyCharacterNameOfAccount(accountId: string): Promise<string | null> {
  const { rows } = await getPool().query<{ name: string }>(
    `SELECT "Name" AS name FROM data."Character" WHERE "AccountId" = $1 ORDER BY "CharacterSlot" LIMIT 1`,
    [accountId],
  );
  return rows[0]?.name ?? null;
}
