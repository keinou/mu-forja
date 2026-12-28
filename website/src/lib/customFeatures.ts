import { getPool } from "@/lib/db";

export type CharacterOption = { name: string; className: string | null };

export async function listCharacters(): Promise<CharacterOption[]> {
  const pool = getPool();
  const result = await pool.query<{ name: string; class_name: string | null }>(
    `SELECT c."Name" AS name, split_part(cc."Name", '||', 1) AS class_name
     FROM data."Character" c
     LEFT JOIN config."CharacterClass" cc ON cc."Id" = c."CharacterClassId"
     ORDER BY c."Name"`,
  );
  return result.rows.map((r) => ({ name: r.name, className: r.class_name }));
}

export async function findCharacter(name: string): Promise<{ id: string; name: string; accountId: string } | null> {
  const pool = getPool();
  const result = await pool.query<{ id: string; name: string; account_id: string }>(
    `SELECT "Id" AS id, "Name" AS name, "AccountId" AS account_id
     FROM data."Character"
     WHERE lower("Name") = lower($1)
     LIMIT 1`,
    [name],
  );
  const row = result.rows[0];
  return row ? { id: row.id, name: row.name, accountId: row.account_id } : null;
}

const caps: Record<string, number> = {
  max_hp: 120,
  phys_dmg: 30,
  wiz_dmg: 30,
  defense: 30,
  money: 0.1,
};

export async function bestiaryFor(characterName: string | null) {
  const pool = getPool();
  const characters = await listCharacters();
  const catalog = await pool.query(
    `SELECT monster_number, monster_name, monster_level, tier, kills_required, bonus_stat, bonus_value, bonus_label
     FROM custom.bestiary_pet_catalog
     ORDER BY monster_level, monster_number`,
  );

  if (!characterName) {
    return {
      characters,
      character: null,
      unlocked: 0,
      catalogSize: catalog.rows.length,
      equipped: null,
      bonuses: { max_hp: 0, phys_dmg: 0, wiz_dmg: 0, defense: 0, money: 0 },
      entries: catalog.rows.map((row) => ({ ...row, kills: 0, unlocked: false, equipped: false })),
    };
  }

  const character = await findCharacter(characterName);
  if (!character) {
    return { characters, character: null, missing: true, catalogSize: catalog.rows.length, entries: [] };
  }

  const progress = await pool.query(
    `SELECT monster_number, kills, unlocked_at IS NOT NULL AS unlocked, equipped
     FROM custom.character_bestiary
     WHERE character_id = $1`,
    [character.id],
  );
  const byNumber = new Map<number, { kills: number; unlocked: boolean; equipped: boolean }>();
  for (const row of progress.rows) {
    byNumber.set(Number(row.monster_number), {
      kills: Number(row.kills),
      unlocked: Boolean(row.unlocked),
      equipped: Boolean(row.equipped),
    });
  }

  const bonuses = { max_hp: 0, phys_dmg: 0, wiz_dmg: 0, defense: 0, money: 0 };
  let unlocked = 0;
  let equipped: { monster_number: number; monster_name: string; tier: string } | null = null;
  const entries = catalog.rows.map((row) => {
    const p = byNumber.get(Number(row.monster_number));
    const isUnlocked = p?.unlocked ?? false;
    if (isUnlocked) {
      unlocked++;
      const stat = String(row.bonus_stat) as keyof typeof bonuses;
      if (stat in bonuses) bonuses[stat] += Number(row.bonus_value);
    }
    if (p?.equipped) {
      equipped = { monster_number: Number(row.monster_number), monster_name: String(row.monster_name), tier: String(row.tier) };
    }
    return {
      monster_number: Number(row.monster_number),
      monster_name: String(row.monster_name),
      monster_level: Number(row.monster_level),
      tier: String(row.tier),
      kills_required: Number(row.kills_required),
      bonus_stat: String(row.bonus_stat),
      bonus_value: Number(row.bonus_value),
      bonus_label: String(row.bonus_label),
      kills: p?.kills ?? 0,
      unlocked: isUnlocked,
      equipped: p?.equipped ?? false,
    };
  });

  for (const key of Object.keys(bonuses) as (keyof typeof bonuses)[]) {
    bonuses[key] = Math.min(bonuses[key], caps[key] ?? bonuses[key]);
  }

  return {
    characters,
    character: character.name,
    unlocked,
    catalogSize: catalog.rows.length,
    equipped,
    bonuses,
    entries,
  };
}

export async function equippedPet(characterName: string) {
  const character = await findCharacter(characterName);
  if (!character) return { character: characterName, monster_number: null, monster_name: null, tier: null };
  const pool = getPool();
  const result = await pool.query(
    `SELECT c.monster_number, c.monster_name, c.tier
     FROM custom.character_bestiary b
     JOIN custom.bestiary_pet_catalog c ON c.monster_number = b.monster_number
     WHERE b.character_id = $1 AND b.equipped AND b.unlocked_at IS NOT NULL
     LIMIT 1`,
    [character.id],
  );
  const row = result.rows[0];
  return {
    character: character.name,
    monster_number: row ? Number(row.monster_number) : null,
    monster_name: row ? String(row.monster_name) : null,
    tier: row ? String(row.tier) : null,
  };
}


export async function allEquippedPets() {
  const pool = getPool();
  const result = await pool.query(
    `SELECT ch."Name" AS character, c.monster_number, c.monster_name, c.tier
     FROM custom.character_bestiary b
     JOIN data."Character" ch ON ch."Id" = b.character_id
     JOIN custom.bestiary_pet_catalog c ON c.monster_number = b.monster_number
     WHERE b.equipped AND b.unlocked_at IS NOT NULL
     ORDER BY ch."Name" ASC`,
  );
  return {
    equipped: result.rows.map((r) => ({
      character: String(r.character),
      monster_number: Number(r.monster_number),
      monster_name: String(r.monster_name),
      tier: String(r.tier),
    })),
  };
}
export async function battlePassFor(characterName: string | null) {
  const pool = getPool();
  const characters = await listCharacters();
  const rewards = await pool.query(
    `SELECT level, track, reward_label, zen_amount
     FROM custom.battle_pass_reward
     WHERE season = 1
     ORDER BY level, track`,
  );
  const missions = [
    { id: "daily", label: "Diária: matar 500 monstros hoje (+350 XP)", goal: 500, field: "daily_kills" },
    { id: "daily_dungeon", label: "Diária: concluir 1 Dungeon hoje (+300 XP)", goal: 1, field: "daily_dungeons" },
    { id: "event", label: "Diária: concluir Blood Castle, Devil Square ou Chaos Castle hoje (+250 XP)", goal: 1, field: "daily_events" },
    { id: "weekly", label: "Semanal: matar 5.000 monstros nesta semana (+1.200 XP)", goal: 5000, field: "weekly_kills" },
    { id: "golden", label: "Semanal: matar 5 monstros dourados ou chefes na semana (+800 XP)", goal: 5, field: "golden_kills" },
    { id: "reset", label: "Semanal: completar 3 resets na semana (+800 XP)", goal: 3, field: "weekly_resets" },
  ];

  let progress = null;
  if (characterName) {
    const character = await findCharacter(characterName);
    if (character) {
      // Apply the same Brasília day/week rollover the game server applies, so stale counters read as 0.
      const row = await pool.query(
        `SELECT season, xp, LEAST(30, 1 + (xp / 800)) AS level, is_premium, claimed_free_level, claimed_premium_level,
                CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_kills END AS daily_kills,
                CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_events END AS daily_events,
                CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_dungeons END AS daily_dungeons,
                CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_kill_xp END AS daily_kill_xp,
                CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE weekly_kills END AS weekly_kills,
                CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE golden_kills END AS golden_kills,
                CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE weekly_resets END AS weekly_resets,
                resets_done, event_completions
         FROM custom.character_battle_pass
         WHERE character_id = $1`,
        [character.id],
      );
      const p = row.rows[0];
      progress = {
        character: character.name,
        season: p ? Number(p.season) : 1,
        xp: p ? Number(p.xp) : 0,
        level: p ? Number(p.level) : 1,
        is_premium: p ? Boolean(p.is_premium) : false,
        claimed_free_level: p ? Number(p.claimed_free_level) : 0,
        claimed_premium_level: p ? Number(p.claimed_premium_level) : 0,
        daily_kills: p ? Number(p.daily_kills) : 0,
        daily_events: p ? Number(p.daily_events) : 0,
        daily_dungeons: p ? Number(p.daily_dungeons) : 0,
        daily_kill_xp: p ? Number(p.daily_kill_xp) : 0,
        weekly_kills: p ? Number(p.weekly_kills) : 0,
        golden_kills: p ? Number(p.golden_kills) : 0,
        weekly_resets: p ? Number(p.weekly_resets) : 0,
        resets_done: p ? Number(p.resets_done) : 0,
        event_completions: p ? Number(p.event_completions) : 0,
      };
    }
  }

  return {
    season: 1,
    title: "Passe da Forja — Temporada 1",
    xpPerLevel: 800,
    maxLevel: 30,
    characters,
    progress,
    missions,
    rewards: rewards.rows.map((r) => ({
      level: Number(r.level),
      track: String(r.track),
      reward_label: String(r.reward_label),
      zen_amount: Number(r.zen_amount),
    })),
  };
}

const VIP_TIERS = [
  {
    tier: 0,
    name: "Free",
    expBonusPercent: 0,
    resetDiscountPercent: 0,
    extraVaults: 0,
    totalVaults: 1,
    chaosBonusPercent: 0,
    perks: ["1 baú da conta (Baú 1)", "1 Dungeon por dia", "Progresso completo sem pagar"],
  },
  {
    tier: 1,
    name: "VIP",
    expBonusPercent: 25,
    resetDiscountPercent: 25,
    extraVaults: 2,
    totalVaults: 3,
    chaosBonusPercent: 10,
    perks: [
      "+25% EXP e Master EXP",
      "-25% Zen no /reset",
      "+2 baús extras (3 baús)",
      "+10% na Chaos Machine e em Joias",
      "3 Dungeons diárias (vs 1 Free)",
    ],
  },
] as const;

export async function vipFor(characterName: string) {
  const character = await findCharacter(characterName);
  if (!character) return null;
  const pool = getPool();
  const result = await pool.query<{ tier: number; expires_at: Date | null }>(
    `SELECT tier, expires_at
     FROM custom.account_vip
     WHERE account_id = $1`,
    [character.accountId],
  );
  const row = result.rows[0];
  const expiresAt = row?.expires_at ? new Date(row.expires_at) : null;
  const expired = Boolean(expiresAt && expiresAt.getTime() <= Date.now());
  const rawTier = row ? Number(row.tier) : 0;
  const tier = !row || expired || rawTier < 1 ? 0 : 1;
  const info = VIP_TIERS[tier] ?? VIP_TIERS[0];
  return {
    character: character.name,
    tier,
    tierName: info.name,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    expired,
    active: tier > 0,
    perks: info.perks,
    expBonusPercent: info.expBonusPercent,
    resetDiscountPercent: info.resetDiscountPercent,
    extraVaults: info.extraVaults,
    totalVaults: info.totalVaults,
    chaosBonusPercent: info.chaosBonusPercent,
    zeroPayToWin: true,
    comparison: VIP_TIERS,
  };
}

export async function equipPet(characterName: string, monsterNumber: number | null) {
  const character = await findCharacter(characterName);
  if (!character) {
    return { status: 404, body: { message: "Personagem não encontrado.", character: characterName, monster_number: null } };
  }
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (monsterNumber !== null) {
      const unlocked = await client.query(
        `SELECT 1
         FROM custom.character_bestiary
         WHERE character_id = $1 AND monster_number = $2 AND unlocked_at IS NOT NULL`,
        [character.id, monsterNumber],
      );
      if (unlocked.rowCount === 0) {
        await client.query("ROLLBACK");
        return {
          status: 409,
          body: { message: "Este pet ainda não foi desbloqueado neste personagem.", character: character.name, monster_number: null },
        };
      }
    }
    await client.query(
      `UPDATE custom.character_bestiary SET equipped = false WHERE character_id = $1 AND equipped`,
      [character.id],
    );
    if (monsterNumber !== null) {
      await client.query(
        `UPDATE custom.character_bestiary
         SET equipped = true
         WHERE character_id = $1 AND monster_number = $2 AND unlocked_at IS NOT NULL`,
        [character.id, monsterNumber],
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }

  const equipped = await pool.query(
    `SELECT c.monster_number, c.monster_name, c.tier
     FROM custom.character_bestiary b
     JOIN custom.bestiary_pet_catalog c ON c.monster_number = b.monster_number
     WHERE b.character_id = $1 AND b.equipped AND b.unlocked_at IS NOT NULL
     LIMIT 1`,
    [character.id],
  );
  const row = equipped.rows[0];
  return {
    status: 200,
    body: {
      character: character.name,
      monster_number: row ? Number(row.monster_number) : null,
      monster_name: row ? String(row.monster_name) : null,
      tier: row ? String(row.tier) : null,
    },
  };
}
