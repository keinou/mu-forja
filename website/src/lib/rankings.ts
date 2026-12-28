import { getPool } from "./db";
import { cleanClassName, familyOf } from "./classes";

export type RankedCharacter = {
  rank: number;
  name: string;
  className: string;
  family: string;
  level: number;
  masterLevel: number;
  resets: number;
  pk: number;
};

export type RankedGuild = {
  rank: number;
  name: string;
  score: number;
  members: number;
  master: string | null;
};

const LEVEL = "560931ad-0901-4342-b7f4-fd2e2fcc0563";
const MASTER = "70cd8c10-391a-4c51-9aa4-a854600e3a9f";
const RESETS = "89a891a7-f9f9-4ab5-af36-12056e53a5f7";

export async function topCharacters(limit = 50): Promise<RankedCharacter[]> {
  const { rows } = await getPool().query(
    `
    SELECT c."Name" AS name,
           cc."Name" AS class_name,
           c."PlayerKillCount" AS pk,
           COALESCE(MAX(CASE WHEN sa."DefinitionId" = $1::uuid THEN sa."Value" END), 1) AS level,
           COALESCE(MAX(CASE WHEN sa."DefinitionId" = $2::uuid THEN sa."Value" END), 0) AS master_level,
           COALESCE(MAX(CASE WHEN sa."DefinitionId" = $3::uuid THEN sa."Value" END), 0) AS resets
    FROM data."Character" c
    JOIN config."CharacterClass" cc ON cc."Id" = c."CharacterClassId"
    LEFT JOIN data."Account" a ON a."Id" = c."AccountId"
    LEFT JOIN data."StatAttribute" sa ON sa."CharacterId" = c."Id"
    WHERE COALESCE(a."IsBot", false) = false
      AND COALESCE(a."IsTemplate", false) = false
      AND c."CharacterStatus" = 0
    GROUP BY c."Id", c."Name", cc."Name", c."PlayerKillCount"
    ORDER BY resets DESC, level DESC, master_level DESC, c."Experience" DESC, c."Name" ASC
    LIMIT $4
    `,
    [LEVEL, MASTER, RESETS, limit],
  );

  return rows.map((r, i) => {
    const className = cleanClassName(r.class_name);
    return {
      rank: i + 1,
      name: r.name,
      className,
      family: familyOf(className),
      level: Math.floor(Number(r.level)),
      masterLevel: Math.floor(Number(r.master_level)),
      resets: Math.floor(Number(r.resets)),
      pk: Number(r.pk) || 0,
    };
  });
}

export async function topGuilds(limit = 20): Promise<RankedGuild[]> {
  const { rows } = await getPool().query(
    `
    SELECT g."Name" AS name,
           g."Score" AS score,
           COUNT(gm."Id")::int AS members,
           MAX(CASE WHEN gm."Status" = 128 THEN c."Name" END) AS master
    FROM guild."Guild" g
    LEFT JOIN guild."GuildMember" gm ON gm."GuildId" = g."Id"
    LEFT JOIN data."Character" c ON c."Id" = gm."Id"
    GROUP BY g."Id", g."Name", g."Score"
    ORDER BY g."Score" DESC, members DESC, g."Name" ASC
    LIMIT $1
    `,
    [limit],
  );
  return rows.map((r, i) => ({
    rank: i + 1,
    name: r.name,
    score: Number(r.score) || 0,
    members: Number(r.members) || 0,
    master: r.master ?? null,
  }));
}

export async function serverCounts() {
  const { rows } = await getPool().query(
    `SELECT (SELECT COUNT(*) FROM data."Account" WHERE "IsBot" = false AND "IsTemplate" = false)::int AS accounts,
            (SELECT COUNT(*) FROM data."Character")::int AS characters,
            (SELECT COUNT(*) FROM guild."Guild")::int AS guilds`,
  );
  return rows[0] as { accounts: number; characters: number; guilds: number };
}
