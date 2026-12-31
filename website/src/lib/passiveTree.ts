import { getPool } from "@/lib/db";

export type TreeNodeKind = "start" | "small" | "notable" | "keystone" | "socket";

export type TreeNode = {
  id: number;
  code: string;
  kind: TreeNodeKind;
  name: string;
  region: string;
  classStart: string | null;
  x: number;
  y: number;
  description: string;
  enabled: boolean;
  pvpHalf: boolean;
};

export type TreeEdge = [number, number];

export type TreeCatalog = { nodes: TreeNode[]; edges: TreeEdge[] };

export type CharacterTree = {
  id: string;
  name: string;
  className: string;
  resets: number;
  masterLevel: number;
  pets: number;
  fromResets: number;
  fromMaster: number;
  fromBestiary: number;
  earned: number;
  spent: number;
  allocated: number[];
  fullRespecs: number;
  launchRefundUsed: boolean;
};

/** Read-only: catálogo público da árvore (nós, ligações). */
export async function getPassiveTreeCatalog(): Promise<TreeCatalog> {
  const pool = getPool();
  const [nodes, edges, effects] = await Promise.all([
    pool.query(
      `SELECT node_id, code, kind, name, region, class_start, x, y, description, enabled
         FROM custom.passive_tree_node ORDER BY node_id`,
    ),
    pool.query(`SELECT node_a, node_b FROM custom.passive_tree_edge ORDER BY node_a, node_b`),
    pool.query(`SELECT node_id, bool_or(pvp_factor < 1) AS half FROM custom.passive_tree_effect GROUP BY node_id`),
  ]);
  const half = new Map<number, boolean>();
  for (const r of effects.rows) half.set(Number(r.node_id), Boolean(r.half));
  return {
    nodes: nodes.rows.map((r) => ({
      id: Number(r.node_id),
      code: String(r.code),
      kind: r.kind as TreeNodeKind,
      name: String(r.name),
      region: String(r.region),
      classStart: r.class_start ? String(r.class_start) : null,
      x: Number(r.x),
      y: Number(r.y),
      description: String(r.description ?? ""),
      enabled: Boolean(r.enabled),
      pvpHalf: half.get(Number(r.node_id)) ?? false,
    })),
    edges: edges.rows.map((r) => [Number(r.node_a), Number(r.node_b)] as TreeEdge),
  };
}

export function pointsFromSources(resets: number, masterLevel: number, pets: number) {
  const fromResets = Math.min(Math.max(0, resets), 100);
  const fromMaster = Math.min(Math.floor(Math.max(0, masterLevel) / 10), 20);
  const fromBestiary = Math.min(Math.floor(Math.max(0, pets) / 50), 7);
  return { fromResets, fromMaster, fromBestiary, earned: fromResets + fromMaster + fromBestiary };
}

/**
 * Read-only: alocações SOMENTE dos personagens da conta informada (privacidade).
 * O filtro por AccountId é obrigatório e vem da sessão, nunca da URL.
 */
export async function getAccountPassiveTrees(accountId: string): Promise<CharacterTree[]> {
  const pool = getPool();
  const chars = await pool.query(
    `SELECT c."Id" AS id, c."Name" AS name, cc."Name" AS class_name,
            COALESCE((SELECT s."Value" FROM data."StatAttribute" s
                       WHERE s."CharacterId" = c."Id" AND s."DefinitionId" = '89a891a7-f9f9-4ab5-af36-12056e53a5f7' LIMIT 1), 0) AS resets,
            COALESCE((SELECT s."Value" FROM data."StatAttribute" s
                       WHERE s."CharacterId" = c."Id" AND s."DefinitionId" = '70cd8c10-391a-4c51-9aa4-a854600e3a9f' LIMIT 1), 0) AS master_level,
            (SELECT count(*) FROM custom.character_bestiary b WHERE b.character_id = c."Id" AND b.unlocked_at IS NOT NULL) AS pets
       FROM data."Character" c
       LEFT JOIN config."CharacterClass" cc ON cc."Id" = c."CharacterClassId"
      WHERE c."AccountId" = $1
      ORDER BY c."Name"`,
    [accountId],
  );
  const ids = chars.rows.map((r) => String(r.id));
  if (ids.length === 0) return [];
  const [alloc, state] = await Promise.all([
    pool.query(
      `SELECT p.character_id, p.node_id
         FROM custom.character_passive_node p
         JOIN data."Character" c ON c."Id" = p.character_id
        WHERE c."AccountId" = $1`,
      [accountId],
    ),
    pool.query(
      `SELECT s.character_id, s.full_respecs, s.launch_refund_used
         FROM custom.character_passive_state s
         JOIN data."Character" c ON c."Id" = s.character_id
        WHERE c."AccountId" = $1`,
      [accountId],
    ),
  ]);
  const byChar = new Map<string, number[]>();
  for (const r of alloc.rows) {
    const k = String(r.character_id);
    if (!byChar.has(k)) byChar.set(k, []);
    byChar.get(k)!.push(Number(r.node_id));
  }
  const st = new Map<string, { full: number; refund: boolean }>();
  for (const r of state.rows) st.set(String(r.character_id), { full: Number(r.full_respecs), refund: Boolean(r.launch_refund_used) });

  return chars.rows.map((r) => {
    const id = String(r.id);
    const resets = Number(r.resets) || 0;
    const masterLevel = Number(r.master_level) || 0;
    const pets = Number(r.pets) || 0;
    const allocated = byChar.get(id) ?? [];
    const src = pointsFromSources(resets, masterLevel, pets);
    return {
      id,
      name: String(r.name),
      className: r.class_name ? String(r.class_name) : "",
      resets,
      masterLevel,
      pets,
      ...src,
      spent: allocated.length,
      allocated,
      fullRespecs: st.get(id)?.full ?? 0,
      launchRefundUsed: st.get(id)?.refund ?? false,
    };
  });
}
