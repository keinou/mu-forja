import { getPool } from "./db";

export type DungeonRankMode = "solo" | "party";

export type DungeonDropRarity = "common" | "uncommon" | "rare" | "epic";

export interface DungeonDropEntry {
  item: string;
  qty: string;
  chancePct: number;
  rarity: DungeonDropRarity;
}

export interface DungeonRareChances {
  excellent: string;
  excellentOptions: string;
  featherOrCrest: string;
  jackpot: string;
}

export interface DungeonTierMeta {
  tier: number;
  name: string;
  recommended: string;
  waves: number;
  mobsPerWave: number;
  hpMultiplier: number;
  waveHpMultiplier: number;
  bossHealth: number;
  bossName: string;
  waveList: string[];
  mechanics: string[];
  dropTable: DungeonDropEntry[];
  rewards: {
    zen: number;
    bless: number;
    soul: number;
    chaos: number;
    life: number;
    creation: number;
    summary: string;
    zenRange: string;
    jewels: string;
    lootTable: string[];
    rareChances: DungeonRareChances;
  };
}

export interface DungeonMeta {
  key: string;
  name: string;
  arena: string;
  timeLimitMinutes: number;
  description: string;
  bossName: string;
  waves: string[];
  tiers: DungeonTierMeta[];
}

export interface DungeonRankRow {
  rank: number;
  leaderName: string;
  partyMembers: string;
  partySize: number;
  durationMs: number;
  formattedTime: string;
  completedAt: string;
}

export const DUNGEON_CRIPTA: DungeonMeta = {
  key: "cripta_da_forja",
  name: "Cripta da Forja",
  arena: "Arena Instanciada (Privada — Solo ou Party)",
  timeLimitMinutes: 10,
  bossName: "Lorde Gorgon",
  waves: ["Wave 1: Skeleton Warrior, Skeleton Archer, Lich", "Wave 2: Hell Hound, Poison Bull, Dark Knight", "Wave 3: Death Gorgon, Death Knight, Cursed Wizard"],
  description:
    "Endgame de progressão por resets: as mesmas 3 ondas da cripta e o mesmo Boss, o Lorde Gorgon, em todos os 5 tiers. A dificuldade escala HP, dano, defesa e mecânicas de Boss. O ranking separa Solo e Party, e cada participante recebe um loot sorteado com chance explícita por item.",
  tiers: [
    {
      tier: 1,
      name: "Normal",
      recommended: "3–5+ Resets (Solo) · Lv 350+ (Party)",
      waves: 3,
      mobsPerWave: 8,
      hpMultiplier: 3.5,
      waveHpMultiplier: 3.5,
      bossHealth: 450000,
      bossName: "Lorde Gorgon",
      waveList: ["Wave 1: Skeleton Warrior, Skeleton Archer, Lich", "Wave 2: Hell Hound, Poison Bull, Dark Knight", "Wave 3: Death Gorgon, Death Knight, Cursed Wizard"],
      mechanics: [
        "Fenda Sísmica (AoE telegrafado no Boss, raio 4, 3s para sair)",
        "Fúria da Forja (a 25% HP: +35% dano e mecânicas mais rápidas)",
      ],
      dropTable: [
      { item: "Zen", qty: "1,5M–3M", chancePct: 100, rarity: "common" },
      { item: "Jewel of Bless", qty: "1–2", chancePct: 100, rarity: "common" },
      { item: "Jewel of Soul", qty: "1", chancePct: 45, rarity: "uncommon" },
      { item: "Jewel of Chaos", qty: "1", chancePct: 25, rarity: "uncommon" },
      { item: "Jewel of Life", qty: "1", chancePct: 10, rarity: "rare" },
      { item: "Jewel of Creation", qty: "1", chancePct: 5, rarity: "rare" },
      { item: "Item Excellent (1–2 opções + Luck/Skill)", qty: "1", chancePct: 15, rarity: "rare" },
      { item: "Loch's Feather / Crest of Monarch", qty: "1", chancePct: 2, rarity: "epic" },
      { item: "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation)", qty: "1", chancePct: 3, rarity: "epic" },
      ],
      rewards: { zen: 2000000, bless: 1, soul: 0, chaos: 0, life: 0, creation: 0, summary: "1.5M-3M Zen · Bless 100% · Soul 45% · Chaos 25% · Exc 15% · Pena 2%",
        zenRange: "1,5M–3M Zen",
        jewels: "Cada joia e item raro tem chance própria — veja a tabela de drops",
        lootTable: ["Zen: 1,5M–3M (100%)", "Jewel of Bless: 1–2 (100%)", "Jewel of Soul: 1 (45%)", "Jewel of Chaos: 1 (25%)", "Jewel of Life: 1 (10%)", "Jewel of Creation: 1 (5%)", "Item Excellent (1–2 opções + Luck/Skill): 1 (15%)", "Loch's Feather / Crest of Monarch: 1 (2%)", "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation): 1 (3%)"],
        rareChances: { excellent: "15%", excellentOptions: "Item Excellent (1–2 opções + Luck/Skill)", featherOrCrest: "2%", jackpot: "3%" },
      },
    },
    {
      tier: 2,
      name: "Veterano",
      recommended: "8–10+ Resets (Solo) · 5+ Resets (Party)",
      waves: 3,
      mobsPerWave: 10,
      hpMultiplier: 8,
      waveHpMultiplier: 8,
      bossHealth: 1200000,
      bossName: "Lorde Gorgon",
      waveList: ["Wave 1: Skeleton Warrior, Skeleton Archer, Lich", "Wave 2: Hell Hound, Poison Bull, Dark Knight", "Wave 3: Death Gorgon, Death Knight, Cursed Wizard"],
      mechanics: [
        "Fenda Sísmica (AoE telegrafado no Boss, raio 4, 3s para sair)",
        "Fúria da Forja (a 25% HP: +35% dano e mecânicas mais rápidas)",
        "Poças da Cripta (AoE sob até 2 jogadores, raio 3, 2,5s para sair)",
      ],
      dropTable: [
      { item: "Zen", qty: "4M–7M", chancePct: 100, rarity: "common" },
      { item: "Jewel of Bless", qty: "1–3", chancePct: 100, rarity: "common" },
      { item: "Jewel of Soul", qty: "1–2", chancePct: 100, rarity: "common" },
      { item: "Jewel of Chaos", qty: "1", chancePct: 45, rarity: "uncommon" },
      { item: "Jewel of Life", qty: "1", chancePct: 25, rarity: "uncommon" },
      { item: "Jewel of Creation", qty: "1", chancePct: 12, rarity: "rare" },
      { item: "Item Excellent (1–2 opções + Luck/Skill)", qty: "1", chancePct: 28, rarity: "rare" },
      { item: "Loch's Feather / Crest of Monarch", qty: "1", chancePct: 6, rarity: "epic" },
      { item: "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation)", qty: "1", chancePct: 6, rarity: "epic" },
      ],
      rewards: { zen: 5000000, bless: 2, soul: 0, chaos: 0, life: 0, creation: 0, summary: "4M-7M Zen · Bless 100% · Soul 100% · Chaos 45% · Exc 28% · Pena 6%",
        zenRange: "4M–7M Zen",
        jewels: "Cada joia e item raro tem chance própria — veja a tabela de drops",
        lootTable: ["Zen: 4M–7M (100%)", "Jewel of Bless: 1–3 (100%)", "Jewel of Soul: 1–2 (100%)", "Jewel of Chaos: 1 (45%)", "Jewel of Life: 1 (25%)", "Jewel of Creation: 1 (12%)", "Item Excellent (1–2 opções + Luck/Skill): 1 (28%)", "Loch's Feather / Crest of Monarch: 1 (6%)", "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation): 1 (6%)"],
        rareChances: { excellent: "28%", excellentOptions: "Item Excellent (1–2 opções + Luck/Skill)", featherOrCrest: "6%", jackpot: "6%" },
      },
    },
    {
      tier: 3,
      name: "Pesadelo",
      recommended: "15+ Resets (Solo) · 10+ Resets (Party)",
      waves: 3,
      mobsPerWave: 12,
      hpMultiplier: 16,
      waveHpMultiplier: 16,
      bossHealth: 2800000,
      bossName: "Lorde Gorgon",
      waveList: ["Wave 1: Skeleton Warrior, Skeleton Archer, Lich", "Wave 2: Hell Hound, Poison Bull, Dark Knight", "Wave 3: Death Gorgon, Death Knight, Cursed Wizard"],
      mechanics: [
        "Fenda Sísmica (AoE telegrafado no Boss, raio 4, 3s para sair)",
        "Fúria da Forja (a 25% HP: +35% dano e mecânicas mais rápidas)",
        "Poças da Cripta (AoE sob até 2 jogadores, raio 3, 2,5s para sair)",
        "Guardas da Cripta (a 60% HP: mate os 2 guardas em 12s ou cada um cura 12% do Boss)",
      ],
      dropTable: [
      { item: "Zen", qty: "8M–14M", chancePct: 100, rarity: "common" },
      { item: "Jewel of Bless", qty: "2–4", chancePct: 100, rarity: "common" },
      { item: "Jewel of Soul", qty: "1–3", chancePct: 100, rarity: "common" },
      { item: "Jewel of Chaos", qty: "1–2", chancePct: 80, rarity: "uncommon" },
      { item: "Jewel of Life", qty: "1", chancePct: 45, rarity: "uncommon" },
      { item: "Jewel of Creation", qty: "1", chancePct: 25, rarity: "rare" },
      { item: "Item Excellent (1–3 opções + Luck/Skill)", qty: "1", chancePct: 45, rarity: "rare" },
      { item: "Loch's Feather / Crest of Monarch", qty: "1", chancePct: 12, rarity: "epic" },
      { item: "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation)", qty: "1", chancePct: 10, rarity: "epic" },
      ],
      rewards: { zen: 10000000, bless: 3, soul: 0, chaos: 0, life: 0, creation: 0, summary: "8M-14M Zen · Bless 100% · Soul 100% · Chaos 80% · Exc 45% · Pena 12%",
        zenRange: "8M–14M Zen",
        jewels: "Cada joia e item raro tem chance própria — veja a tabela de drops",
        lootTable: ["Zen: 8M–14M (100%)", "Jewel of Bless: 2–4 (100%)", "Jewel of Soul: 1–3 (100%)", "Jewel of Chaos: 1–2 (80%)", "Jewel of Life: 1 (45%)", "Jewel of Creation: 1 (25%)", "Item Excellent (1–3 opções + Luck/Skill): 1 (45%)", "Loch's Feather / Crest of Monarch: 1 (12%)", "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation): 1 (10%)"],
        rareChances: { excellent: "45%", excellentOptions: "Item Excellent (1–3 opções + Luck/Skill)", featherOrCrest: "12%", jackpot: "10%" },
      },
    },
    {
      tier: 4,
      name: "Inferno",
      recommended: "22+ Resets (Solo) · 15+ Resets (Party)",
      waves: 3,
      mobsPerWave: 14,
      hpMultiplier: 30,
      waveHpMultiplier: 30,
      bossHealth: 6000000,
      bossName: "Lorde Gorgon",
      waveList: ["Wave 1: Skeleton Warrior, Skeleton Archer, Lich", "Wave 2: Hell Hound, Poison Bull, Dark Knight", "Wave 3: Death Gorgon, Death Knight, Cursed Wizard"],
      mechanics: [
        "Fenda Sísmica (AoE telegrafado no Boss, raio 4, 3s para sair)",
        "Fúria da Forja (a 25% HP: +35% dano e mecânicas mais rápidas)",
        "Poças da Cripta (AoE sob até 2 jogadores, raio 3, 2,5s para sair)",
        "Guardas da Cripta (a 60% HP: mate os 2 guardas em 12s ou cada um cura 12% do Boss)",
        "Escudo da Cripta (a 50% HP: Boss invulnerável até destruir os 2 Cristais)",
      ],
      dropTable: [
      { item: "Zen", qty: "15M–26M", chancePct: 100, rarity: "common" },
      { item: "Jewel of Bless", qty: "3–6", chancePct: 100, rarity: "common" },
      { item: "Jewel of Soul", qty: "2–4", chancePct: 100, rarity: "common" },
      { item: "Jewel of Chaos", qty: "1–2", chancePct: 100, rarity: "common" },
      { item: "Jewel of Life", qty: "1–3", chancePct: 85, rarity: "uncommon" },
      { item: "Jewel of Creation", qty: "1–2", chancePct: 55, rarity: "rare" },
      { item: "Item Excellent (2–3 opções + Luck/Skill)", qty: "1", chancePct: 70, rarity: "rare" },
      { item: "Loch's Feather / Crest of Monarch", qty: "1", chancePct: 20, rarity: "epic" },
      { item: "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation)", qty: "1", chancePct: 15, rarity: "epic" },
      ],
      rewards: { zen: 20000000, bless: 4, soul: 0, chaos: 0, life: 0, creation: 0, summary: "15M-26M Zen · Bless 100% · Soul 100% · Chaos 100% · Life 85% · Exc 70% · Pena 20%",
        zenRange: "15M–26M Zen",
        jewels: "Cada joia e item raro tem chance própria — veja a tabela de drops",
        lootTable: ["Zen: 15M–26M (100%)", "Jewel of Bless: 3–6 (100%)", "Jewel of Soul: 2–4 (100%)", "Jewel of Chaos: 1–2 (100%)", "Jewel of Life: 1–3 (85%)", "Jewel of Creation: 1–2 (55%)", "Item Excellent (2–3 opções + Luck/Skill): 1 (70%)", "Loch's Feather / Crest of Monarch: 1 (20%)", "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation): 1 (15%)"],
        rareChances: { excellent: "70%", excellentOptions: "Item Excellent (2–3 opções + Luck/Skill)", featherOrCrest: "20%", jackpot: "15%" },
      },
    },
    {
      tier: 5,
      name: "Mítico",
      recommended: "28–30 Resets (Quase Full) · 22+ Resets (Party)",
      waves: 3,
      mobsPerWave: 15,
      hpMultiplier: 55,
      waveHpMultiplier: 55,
      bossHealth: 12000000,
      bossName: "Lorde Gorgon",
      waveList: ["Wave 1: Skeleton Warrior, Skeleton Archer, Lich", "Wave 2: Hell Hound, Poison Bull, Dark Knight", "Wave 3: Death Gorgon, Death Knight, Cursed Wizard"],
      mechanics: [
        "Fenda Sísmica (AoE telegrafado no Boss, raio 4, 3s para sair)",
        "Fúria da Forja (a 25% HP: +35% dano e mecânicas mais rápidas)",
        "Poças da Cripta (AoE sob até 2 jogadores, raio 3, 2,5s para sair)",
        "Guardas da Cripta (a 60% HP: mate os 2 guardas em 12s ou cada um cura 12% do Boss)",
        "Escudo da Cripta (a 50% HP e de novo a 20% HP: Boss invulnerável até destruir os 2 Cristais)",
        "Colapso da Forja (a 35% HP e a cada 28s: corra para o círculo dourado em 3,5s ou perca 90% do HP máximo)",
      ],
      dropTable: [
      { item: "Zen", qty: "30M–50M", chancePct: 100, rarity: "common" },
      { item: "Jewel of Bless", qty: "5–8", chancePct: 100, rarity: "common" },
      { item: "Jewel of Soul", qty: "4–6", chancePct: 100, rarity: "common" },
      { item: "Jewel of Chaos", qty: "2–3", chancePct: 100, rarity: "common" },
      { item: "Jewel of Life", qty: "2–4", chancePct: 100, rarity: "common" },
      { item: "Jewel of Creation", qty: "1–3", chancePct: 90, rarity: "rare" },
      { item: "Item Excellent (2–4 opções, +3 a +7, Luck/Skill)", qty: "1", chancePct: 100, rarity: "epic" },
      { item: "Loch's Feather / Crest of Monarch", qty: "1", chancePct: 30, rarity: "epic" },
      { item: "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation)", qty: "1", chancePct: 25, rarity: "epic" },
      ],
      rewards: { zen: 40000000, bless: 6, soul: 0, chaos: 0, life: 0, creation: 0, summary: "30M-50M Zen · Bless 100% · Soul 100% · Creation 90% · Exc 100% · Pena 30%",
        zenRange: "30M–50M Zen",
        jewels: "Cada joia e item raro tem chance própria — veja a tabela de drops",
        lootTable: ["Zen: 30M–50M (100%)", "Jewel of Bless: 5–8 (100%)", "Jewel of Soul: 4–6 (100%)", "Jewel of Chaos: 2–3 (100%)", "Jewel of Life: 2–4 (100%)", "Jewel of Creation: 1–3 (90%)", "Item Excellent (2–4 opções, +3 a +7, Luck/Skill): 1 (100%)", "Loch's Feather / Crest of Monarch: 1 (30%)", "Baú Jackpot de Joias (+3 Bless/Soul, +2 Chaos, +1 Life/Creation): 1 (25%)"],
        rareChances: { excellent: "100%", excellentOptions: "Item Excellent (2–4 opções, +3 a +7, Luck/Skill)", featherOrCrest: "30%", jackpot: "25%" },
      },
    },
  ],
};

export function formatDurationMs(durationMs: number): string {
  const safe = Math.max(0, Math.floor(durationMs));
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const centis = Math.floor((safe % 1000) / 10);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}

export function parseDungeonMode(value: string | null | undefined): DungeonRankMode {
  return value?.trim().toLowerCase() === "party" ? "party" : "solo";
}

export async function getDungeonRanking(
  dungeonKey: string,
  tier: number,
  limit = 10,
  mode: DungeonRankMode = "solo",
): Promise<DungeonRankRow[]> {
  const pool = getPool();
  const safeTier = Math.min(5, Math.max(1, Math.floor(tier) || 1));
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit) || 10));
  const modeFilter = mode === "party" ? "party_size > 1" : "party_size <= 1";
  const res = await pool.query<{
    leader_name: string;
    party_members: string;
    party_size: number;
    duration_ms: number;
    completed_at: Date;
  }>(
    `SELECT leader_name, party_members, party_size, duration_ms, completed_at
     FROM custom.dungeon_run
     WHERE dungeon_key = $1 AND tier = $2 AND ${modeFilter}
     ORDER BY duration_ms ASC, completed_at ASC
     LIMIT $3`,
    [dungeonKey, safeTier, safeLimit],
  );

  return res.rows.map((r, idx) => ({
    rank: idx + 1,
    leaderName: r.leader_name,
    partyMembers: r.party_members,
    partySize: Number(r.party_size) || 1,
    durationMs: Number(r.duration_ms),
    formattedTime: formatDurationMs(Number(r.duration_ms)),
    completedAt: r.completed_at instanceof Date ? r.completed_at.toISOString() : String(r.completed_at),
  }));
}

export const DUNGEON_FREE_DAILY_LIMIT = 1;
export const DUNGEON_VIP_DAILY_LIMIT = 3;

export interface DungeonDailyUsage {
  character: string | null;
  dailyUsed: number;
  dailyLimit: number;
  isVip: boolean;
}

/** Daily dungeon entries used today (Brasília date) by the account that owns the character. */
export async function getDungeonDailyUsage(characterName: string): Promise<DungeonDailyUsage> {
  const pool = getPool();
  const res = await pool.query<{ name: string; is_vip: boolean; used: number }>(
    `SELECT c."Name" AS name,
            EXISTS (
              SELECT 1 FROM custom.account_vip v
              WHERE v.account_id = c."AccountId" AND v.tier >= 1 AND (v.expires_at IS NULL OR v.expires_at > now())
            ) AS is_vip,
            COALESCE((
              SELECT u.entries FROM custom.dungeon_daily_usage u
              WHERE u.account_id = c."AccountId" AND u.usage_date = (now() AT TIME ZONE 'America/Sao_Paulo')::date
            ), 0) AS used
     FROM data."Character" c
     WHERE lower(c."Name") = lower($1)
     LIMIT 1`,
    [characterName],
  );
  const row = res.rows[0];
  if (!row) {
    return { character: null, dailyUsed: 0, dailyLimit: DUNGEON_FREE_DAILY_LIMIT, isVip: false };
  }
  const isVip = Boolean(row.is_vip);
  return {
    character: row.name,
    dailyUsed: Number(row.used) || 0,
    dailyLimit: isVip ? DUNGEON_VIP_DAILY_LIMIT : DUNGEON_FREE_DAILY_LIMIT,
    isVip,
  };
}
