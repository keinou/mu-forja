import { getPool } from "./db";
import {
  COLLECTION_CAPS,
  TIER_MULT,
  type AccountCollectionSummary,
  type CollectionCatalog,
  type CollectionEntry,
  type CollectionSet,
} from "./collectionTypes";

export * from "./collectionTypes";

export async function getCollectionCatalog(): Promise<CollectionCatalog> {
  const pool = getPool();
  const [entriesRes, setsRes, piecesRes] = await Promise.all([
    pool.query<{
      id: number;
      item_group: number;
      item_number: number;
      name: string;
      category: string;
      kind: string;
      weight: string | number;
      max_tier: number;
    }>(
      "SELECT id, item_group, item_number, name, category, kind, weight, max_tier FROM custom.collection_entry WHERE enabled ORDER BY id"
    ),
    pool.query<{
      id: number;
      name: string;
      kind: string;
    }>(
      "SELECT id, name, kind FROM custom.collection_set ORDER BY id"
    ),
    pool.query<{ set_id: number; entry_id: number }>(
      "SELECT set_id, entry_id FROM custom.collection_set_piece ORDER BY set_id, entry_id"
    ),
  ]);

  const entries: CollectionEntry[] = entriesRes.rows.map((r) => ({
    id: Number(r.id),
    group: Number(r.item_group),
    number: Number(r.item_number),
    name: r.name,
    category: r.category,
    maxTier: Number(r.max_tier),
    kind: r.kind,
    baseWeight: Number(r.weight),
  }));

  const pieceMap = new Map<number, number[]>();
  for (const p of piecesRes.rows) {
    const sid = Number(p.set_id);
    const list = pieceMap.get(sid) ?? [];
    list.push(Number(p.entry_id));
    pieceMap.set(sid, list);
  }

  const sets: CollectionSet[] = setsRes.rows.map((s) => {
    const isAnc = s.kind === "ancient";
    return {
      id: Number(s.id),
      name: s.name,
      setType: isAnc ? "ancient" : "normal",
      bonusDef: isAnc ? 2 : 1,
      bonusHp: isAnc ? 4 : 2,
      pieces: pieceMap.get(Number(s.id)) ?? [],
    };
  });

  const categoryCounts: Record<string, number> = {};
  for (const e of entries) {
    categoryCounts[e.category] = (categoryCounts[e.category] ?? 0) + 1;
  }

  return {
    entries,
    sets,
    categoryCounts,
    normalSetCount: sets.filter((s) => s.setType === "normal").length,
    ancientSetCount: sets.filter((s) => s.setType === "ancient").length,
  };
}

export async function getAccountCollection(
  accountId: string,
  catalog: CollectionCatalog
): Promise<AccountCollectionSummary> {
  const pool = getPool();
  const res = await pool.query<{ entry_id: number; tier: number }>(
    "SELECT entry_id, tier FROM custom.account_collection WHERE account_id = $1",
    [accountId]
  );

  const tiers: Record<number, number> = {};
  for (const row of res.rows) {
    tiers[Number(row.entry_id)] = Number(row.tier);
  }

  let rawDef = 0;
  let rawHp = 0;
  let rawDmg = 0;
  let registeredCount = 0;

  const catTotal: Record<string, number> = {};
  const catReg: Record<string, number> = {};

  for (const e of catalog.entries) {
    catTotal[e.category] = (catTotal[e.category] ?? 0) + 1;
    const t = tiers[e.id];
    if (t !== undefined && t >= 0) {
      registeredCount++;
      catReg[e.category] = (catReg[e.category] ?? 0) + 1;
      const mult = TIER_MULT[Math.max(0, Math.min(4, t))] ?? 1;
      const val = e.baseWeight * mult;
      if (e.kind === "arma") rawDmg += val;
      else if (e.kind === "pet") rawHp += val * 5;
      else rawDef += val;
    }
  }

  let normalSetsDone = 0;
  let ancientSetsDone = 0;
  for (const s of catalog.sets) {
    if (s.pieces.length === 0) continue;
    const allHave = s.pieces.every((pid) => {
      const t = tiers[pid];
      if (t === undefined || t < 0) return false;
      if (s.setType === "ancient") return t >= 4;
      return true;
    });
    if (allHave) {
      if (s.setType === "ancient") ancientSetsDone++;
      else normalSetsDone++;
      rawDef += s.bonusDef;
      rawHp += s.bonusHp;
    }
  }

  let categoriesCompleted = 0;
  for (const [cat, total] of Object.entries(catTotal)) {
    if (total > 0 && (catReg[cat] ?? 0) >= total) {
      categoriesCompleted++;
      rawDef += 2;
      rawHp += 4;
      rawDmg += 0.25;
    }
  }

  return {
    registeredCount,
    totalEntries: catalog.entries.length,
    normalSetsDone,
    ancientSetsDone,
    categoriesCompleted,
    bonusDef: Math.min(COLLECTION_CAPS.def, Math.floor(rawDef + 1e-9)),
    bonusHp: Math.min(COLLECTION_CAPS.hp, Math.floor(rawHp + 1e-9)),
    bonusDmg: Math.min(COLLECTION_CAPS.dmg, Math.floor(rawDmg + 1e-9)),
    rawDef,
    rawHp,
    rawDmg,
    tiers,
  };
}
