import { getPool } from "./db";

/**
 * Lista de Drops — monta o catálogo de drops a partir da configuração do OpenMU (somente leitura).
 * Reproduz a lógica de GameLogic/DefaultDropGenerator + GameLogic/Drops/DropRules.
 */

export type DropKind = "monstro" | "mapa" | "aleatorio" | "excellent" | "socket" | "joia" | "quest";
export type ItemCategory = "joias" | "armas" | "armaduras" | "asas" | "caixas" | "outros";

export interface DropItemInfo {
  key: string;
  g: number;
  n: number;
  name: string;
  cat: ItemCategory;
  dropLevel: number;
  maxDropLevel: number | null;
}

export interface DropEntry {
  item: string;
  /** probabilidade por morte, em % (0–100) */
  chance: number;
  kind: DropKind;
  approx?: boolean;
  note?: string;
  eligible?: number;
  groupChance?: number;
  quest?: string;
}

export interface DropProfile {
  maps: string[];
  rolls: number;
  level: number;
  guaranteed: string[];
  entries: DropEntry[];
  money: number | null;
  randomCount: number;
  excellentCount: number;
  jewelCount: number;
  randomChance: number;
  excellentChance: number;
  jewelChance: number;
}

export interface SpawnGroup {
  map: string;
  mapNo: number;
  areas: number;
  qty: number;
  event: boolean;
  note?: string;
  spots: string[];
}

export interface DropMonster {
  n: number;
  name: string;
  level: number;
  hp: number | null;
  maxDrops: number;
  tags: string[];
  spawns: SpawnGroup[];
  profiles: DropProfile[];
}

export interface ItemSource {
  monster: number;
  chance: number;
  kind: DropKind;
  maps: string[];
  approx?: boolean;
  note?: string;
  quest?: string;
}

export interface DungeonTierLoot {
  tier: number;
  zen: string;
  rows: { item: string; g: number; n: number; qty: string; chance: number }[];
}

export interface QuestDrop {
  monster: number;
  item: string;
  quest: string;
  chance: number;
  maps: string[];
}

export interface DropCatalog {
  generatedAt: string;
  rules: { gap: number; excellentDelta: number; baseMoney: number };
  items: Record<string, DropItemInfo>;
  monsters: DropMonster[];
  maps: string[];
  dungeon: DungeonTierLoot[];
  pools: { random: string[][]; socket: string[][]; excellent: string[][] };
  quests: QuestDrop[];
  counts: { monsters: number; items: number; sources: number };
}

const neutral = (s: string | null | undefined) => (s ?? "").split("||")[0];

const MAP_PT: Record<string, string> = {
  Land_of_Trials: "Land of Trials",
  Kanturu_I: "Kanturu I",
  Kanturu_III: "Kanturu III",
  "Swamp Of Calmness": "Swamp of Calmness",
  LaCleon: "Raklion",
  "LaCleon Boss": "Raklion (Boss Selupan)",
  "Kanturu Event": "Kanturu (Evento Maya/Nightmare)",
  LorenMarket: "Loren Market",
};

const EVENT_MAP = /^(Blood Castle|Devil Square|Chaos Castle|Illusion Temple|Doppelgaenger|Fortress of Imperial Guardian|Kanturu Event|LaCleon Boss|Crywolf)/;

function mapName(raw: string): string {
  return MAP_PT[raw] ?? raw.replace(/_/g, " ");
}

const JEWELS = new Set(["12-15", "14-13", "14-14", "14-16", "14-22", "14-31", "14-42"]);
const WINGS = new Set(["13-14", "13-30", "12-30", "12-31"]);

function categorize(g: number, n: number, name: string): ItemCategory {
  const key = g + "-" + n;
  if (JEWELS.has(key) || /jewel/i.test(name)) return "joias";
  if (WINGS.has(key) || (g === 12 && ((n >= 0 && n <= 6) || (n >= 36 && n <= 43) || n === 49 || n === 50))) return "asas";
  if (/box|chest|treasure/i.test(name)) return "caixas";
  if (g <= 5) return "armas";
  if (g >= 6 && g <= 11) return "armaduras";
  return "outros";
}

interface GroupRow {
  id: string;
  d: string;
  chance: number;
  t: number;
  mn: number | null;
  mx: number | null;
  il: number | null;
  monid: string | null;
}

interface ItemRow {
  g: number;
  n: number;
  name: string;
  dl: number;
  mdl: number | null;
  dfm: boolean;
  sock: number;
}

// Invasões: lidas da configuração dos plugins (config.PlugInConfiguration).
interface InvasionMob { MonsterId: number; Count: number; MapIds?: { $values?: number[] } }

const DUNGEON: DungeonTierLoot[] = [
  { tier: 1, zen: "1,5M–3M", rows: [
    { item: "Jewel of Bless", g: 14, n: 13, qty: "1–2", chance: 100 },
    { item: "Jewel of Soul", g: 14, n: 14, qty: "1", chance: 45 },
    { item: "Jewel of Chaos", g: 12, n: 15, qty: "1", chance: 25 },
    { item: "Jewel of Life", g: 14, n: 16, qty: "1", chance: 10 },
    { item: "Jewel of Creation", g: 14, n: 22, qty: "1", chance: 5 },
    { item: "Item Excellent", g: 0, n: 0, qty: "1", chance: 15 },
    { item: "Loch's Feather / Crest of Monarch", g: 13, n: 14, qty: "1", chance: 2 },
    { item: "Baú Jackpot de Joias", g: 14, n: 11, qty: "1", chance: 3 },
  ] },
  { tier: 2, zen: "4M–7M", rows: [
    { item: "Jewel of Bless", g: 14, n: 13, qty: "1–3", chance: 100 },
    { item: "Jewel of Soul", g: 14, n: 14, qty: "1–2", chance: 100 },
    { item: "Jewel of Chaos", g: 12, n: 15, qty: "1", chance: 45 },
    { item: "Jewel of Life", g: 14, n: 16, qty: "1", chance: 25 },
    { item: "Jewel of Creation", g: 14, n: 22, qty: "1", chance: 12 },
    { item: "Item Excellent", g: 0, n: 0, qty: "1", chance: 28 },
    { item: "Loch's Feather / Crest of Monarch", g: 13, n: 14, qty: "1", chance: 6 },
    { item: "Baú Jackpot de Joias", g: 14, n: 11, qty: "1", chance: 6 },
  ] },
  { tier: 3, zen: "8M–14M", rows: [
    { item: "Jewel of Bless", g: 14, n: 13, qty: "2–4", chance: 100 },
    { item: "Jewel of Soul", g: 14, n: 14, qty: "1–3", chance: 100 },
    { item: "Jewel of Chaos", g: 12, n: 15, qty: "1–2", chance: 80 },
    { item: "Jewel of Life", g: 14, n: 16, qty: "1", chance: 45 },
    { item: "Jewel of Creation", g: 14, n: 22, qty: "1", chance: 25 },
    { item: "Item Excellent", g: 0, n: 0, qty: "1", chance: 45 },
    { item: "Loch's Feather / Crest of Monarch", g: 13, n: 14, qty: "1", chance: 12 },
    { item: "Baú Jackpot de Joias", g: 14, n: 11, qty: "1", chance: 10 },
  ] },
  { tier: 4, zen: "15M–26M", rows: [
    { item: "Jewel of Bless", g: 14, n: 13, qty: "3–6", chance: 100 },
    { item: "Jewel of Soul", g: 14, n: 14, qty: "2–4", chance: 100 },
    { item: "Jewel of Chaos", g: 12, n: 15, qty: "1–2", chance: 100 },
    { item: "Jewel of Life", g: 14, n: 16, qty: "1–3", chance: 85 },
    { item: "Jewel of Creation", g: 14, n: 22, qty: "1–2", chance: 55 },
    { item: "Item Excellent", g: 0, n: 0, qty: "1", chance: 70 },
    { item: "Loch's Feather / Crest of Monarch", g: 13, n: 14, qty: "1", chance: 20 },
    { item: "Baú Jackpot de Joias", g: 14, n: 11, qty: "1", chance: 15 },
  ] },
  { tier: 5, zen: "30M–50M", rows: [
    { item: "Jewel of Bless", g: 14, n: 13, qty: "5–8", chance: 100 },
    { item: "Jewel of Soul", g: 14, n: 14, qty: "4–6", chance: 100 },
    { item: "Jewel of Chaos", g: 12, n: 15, qty: "2–3", chance: 100 },
    { item: "Jewel of Life", g: 14, n: 16, qty: "2–4", chance: 100 },
    { item: "Jewel of Creation", g: 14, n: 22, qty: "1–3", chance: 90 },
    { item: "Item Excellent", g: 0, n: 0, qty: "1", chance: 100 },
    { item: "Loch's Feather / Crest of Monarch", g: 13, n: 14, qty: "1", chance: 30 },
    { item: "Baú Jackpot de Joias", g: 14, n: 11, qty: "1", chance: 25 },
  ] },
];

let cache: { at: number; data: DropCatalog } | null = null;
const TTL = 5 * 60 * 1000;

export async function getDropCatalog(): Promise<DropCatalog> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  const data = await buildCatalog();
  cache = { at: Date.now(), data };
  return data;
}

async function buildCatalog(): Promise<DropCatalog> {
  const pool = getPool();
  const [cfgR, mapsR, monR, attrR, spawnR, groupR, mapGR, monGR, giR, itemR, questR, plugR] = await Promise.all([
    pool.query('SELECT "ItemDropLevelGap" gap, "ExcellentItemDropLevelDelta" exc, "BaseMoneyDrop" money FROM config."GameConfiguration" LIMIT 1'),
    pool.query('SELECT "Id" id, "Number" num, "Name" name, "Discriminator" disc FROM config."GameMapDefinition"'),
    pool.query('SELECT "Id" id, "Number" num, "Designation" name, "ObjectKind" ok, "NumberOfMaximumItemDrops" maxd, "DropsNoZen" nozen FROM config."MonsterDefinition"'),
    pool.query('SELECT a."MonsterDefinitionId" mon, d."Designation" attr, a."Value" v FROM config."MonsterAttribute" a JOIN config."AttributeDefinition" d ON d."Id" = a."AttributeDefinitionId"'),
    pool.query('SELECT "MonsterDefinitionId" mon, "GameMapId" map, "X1" x1, "Y1" y1, "X2" x2, "Y2" y2, "Quantity" q, "SpawnTrigger" trig FROM config."MonsterSpawnArea"'),
    pool.query('SELECT "Id" id, "Description" d, "Chance" chance, "ItemType" t, "MinimumMonsterLevel" mn, "MaximumMonsterLevel" mx, "ItemLevel" il, "MonsterId" monid FROM config."DropItemGroup"'),
    pool.query('SELECT "GameMapDefinitionId" map, "DropItemGroupId" gid FROM config."GameMapDefinitionDropItemGroup"'),
    pool.query('SELECT "MonsterDefinitionId" mon, "DropItemGroupId" gid FROM config."MonsterDefinitionDropItemGroup"'),
    pool.query('SELECT x."DropItemGroupId" gid, i."Group" g, i."Number" n FROM config."DropItemGroupItemDefinition" x JOIN config."ItemDefinition" i ON i."Id" = x."ItemDefinitionId"'),
    pool.query('SELECT "Group" g, "Number" n, "Name" name, "DropLevel" dl, "MaximumDropLevel" mdl, "DropsFromMonsters" dfm, "MaximumSockets" sock FROM config."ItemDefinition"'),
    pool.query('SELECT r."DropItemGroupId" gid, q."Name" quest FROM config."QuestItemRequirement" r JOIN config."QuestDefinition" q ON q."Id" = r."QuestDefinitionId" WHERE r."DropItemGroupId" IS NOT NULL'),
    pool.query('SELECT "CustomConfiguration" c, "IsActive" active FROM config."PlugInConfiguration" WHERE "CustomConfiguration" LIKE \'%"Mobs"%\''),
  ]);

  const gap = Number(cfgR.rows[0]?.gap ?? 12);
  const excellentDelta = Number(cfgR.rows[0]?.exc ?? 25);
  const baseMoney = Number(cfgR.rows[0]?.money ?? 7);

  const maps = new Map<string, { num: number; name: string; disc: number }>();
  for (const m of mapsR.rows) maps.set(m.id, { num: Number(m.num), name: neutral(m.name), disc: Number(m.disc) });
  const mapByNum = new Map<number, string>();
  for (const m of maps.values()) if (!mapByNum.has(m.num)) mapByNum.set(m.num, m.name);

  const items = new Map<string, ItemRow>();
  for (const i of itemR.rows) {
    items.set(i.g + "-" + i.n, {
      g: Number(i.g), n: Number(i.n), name: neutral(i.name), dl: Number(i.dl),
      mdl: i.mdl === null ? null : Number(i.mdl), dfm: Boolean(i.dfm), sock: Number(i.sock),
    });
  }

  const groups = new Map<string, GroupRow>();
  for (const g of groupR.rows) {
    groups.set(g.id, {
      id: g.id, d: neutral(g.d), chance: Number(g.chance), t: Number(g.t),
      mn: g.mn === null ? null : Number(g.mn), mx: g.mx === null ? null : Number(g.mx),
      il: g.il === null ? null : Number(g.il), monid: g.monid,
    });
  }
  const mapGroups = new Map<string, string[]>();
  for (const r of mapGR.rows) {
    const list = mapGroups.get(r.map) ?? [];
    list.push(r.gid);
    mapGroups.set(r.map, list);
  }
  const monGroups = new Map<string, string[]>();
  for (const r of monGR.rows) {
    const list = monGroups.get(r.mon) ?? [];
    list.push(r.gid);
    monGroups.set(r.mon, list);
  }
  const groupItems = new Map<string, string[]>();
  for (const r of giR.rows) {
    const list = groupItems.get(r.gid) ?? [];
    list.push(r.g + "-" + r.n);
    groupItems.set(r.gid, list);
  }
  const questOf = new Map<string, string>();
  for (const r of questR.rows) questOf.set(r.gid, neutral(r.quest));

  const attrs = new Map<string, { level?: number; hp?: number }>();
  for (const a of attrR.rows) {
    const name = neutral(a.attr);
    if (name !== "Level" && name !== "Maximum Health") continue;
    const cur = attrs.get(a.mon) ?? {};
    if (name === "Level") cur.level = Math.round(Number(a.v));
    else cur.hp = Math.round(Number(a.v));
    attrs.set(a.mon, cur);
  }

  // Invasões
  const invasions = new Map<number, { label: string; maps: Set<string>; count: number }>();
  for (const p of plugR.rows) {
    if (p.active === false) continue;
    let cfg: { Mobs?: { $values?: InvasionMob[] }; StartMessage?: string; ForceSingleMap?: boolean };
    try { cfg = JSON.parse(p.c); } catch { continue; }
    const mobs = cfg.Mobs?.$values ?? [];
    if (!mobs.length || !cfg.StartMessage) continue;
    const label = /golden/i.test(cfg.StartMessage) ? "Golden Invasion" : /red dragon/i.test(cfg.StartMessage) ? "Invasão Red Dragon" : /white wizard/i.test(cfg.StartMessage) ? "Invasão White Wizard" : "Invasão";
    const anchor = mobs.find((m) => (m.MapIds?.$values ?? []).length > 0);
    for (const mob of mobs) {
      let ids = mob.MapIds?.$values ?? [];
      if (ids.length === 0 && anchor) ids = anchor.MapIds?.$values ?? [];
      const cur = invasions.get(mob.MonsterId) ?? { label, maps: new Set<string>(), count: 0 };
      for (const id of ids) cur.maps.add(mapName(mapByNum.get(id) ?? String(id)));
      cur.count += mob.Count;
      invasions.set(mob.MonsterId, cur);
    }
  }

  const canDrop = (it: ItemRow, lvl: number) => it.dl <= lvl && (it.mdl === null || lvl <= it.mdl);
  const randomPool = (lvl: number, socket: boolean) =>
    [...items.entries()].filter(([, it]) => it.dfm && canDrop(it, lvl) && it.dl > lvl - gap && (it.sock > 0) === socket).map(([k]) => k);

  const catalogItems: Record<string, DropItemInfo> = {};
  const ensureItem = (key: string, level: number | null, groupDesc: string): string => {
    const it = items.get(key);
    if (!it) return key;
    let outKey = key;
    let name = it.name;
    let cat = categorize(it.g, it.n, it.name);
    if (key === "14-11" && level !== null && level >= 8 && level <= 12) {
      outKey = key + "@" + level;
      name = "Box of Kundun +" + (level - 7);
      cat = "caixas";
    } else if (key === "13-14" && level === 1) {
      outKey = key + "@1";
      name = "Crest of Monarch";
      cat = "asas";
    } else if (key === "13-14") {
      name = "Loch's Feather";
      cat = "asas";
    }
    if (groupDesc.startsWith("Box of Kundun")) cat = "caixas";
    if (!catalogItems[outKey]) {
      catalogItems[outKey] = { key: outKey, g: it.g, n: it.n, name, cat, dropLevel: it.dl, maxDropLevel: it.mdl };
    }
    return outKey;
  };

  // Spawns por monstro
  const spawnsByMon = new Map<string, Map<string, { areas: number; qty: number; event: boolean; spots: string[]; trig: Set<number> }>>();
  for (const s of spawnR.rows) {
    const map = maps.get(s.map);
    if (!map) continue;
    const trig = Number(s.trig);
    if (trig === 6) continue;
    const byMap = spawnsByMon.get(s.mon) ?? new Map();
    const label = mapName(map.name) + (map.num === 9 || map.num === 32 ? "" : "");
    const cur = byMap.get(label) ?? { areas: 0, qty: 0, event: false, spots: [], trig: new Set<number>() };
    cur.areas += 1;
    cur.qty += Number(s.q);
    cur.trig.add(trig);
    if (trig !== 0 || EVENT_MAP.test(map.name)) cur.event = true;
    const x1 = Number(s.x1), y1 = Number(s.y1), x2 = Number(s.x2), y2 = Number(s.y2);
    const spot = x1 === x2 && y1 === y2 ? x1 + "," + y1 : Math.round((x1 + x2) / 2) + "," + Math.round((y1 + y2) / 2);
    if (!cur.spots.includes(spot)) cur.spots.push(spot);
    byMap.set(label, cur);
    spawnsByMon.set(s.mon, byMap);
  }

  const monsters: DropMonster[] = [];

  for (const m of monR.rows) {
    const ok = Number(m.ok);
    const num = Number(m.num);
    const name = neutral(m.name);
    const isBox = ok === 7 && (monGroups.get(m.id)?.length ?? 0) > 0;
    if (ok !== 0 && !isBox) continue;
    const spawnMaps = spawnsByMon.get(m.id);
    const invasion = invasions.get(num);
    const hasSpecific = (monGroups.get(m.id)?.length ?? 0) > 0;
    if (!spawnMaps && !invasion && !hasSpecific) continue;
    if (Number(m.maxd) <= 0 && !hasSpecific) continue;

    const at = attrs.get(m.id) ?? {};
    const level = at.level ?? 0;
    const tags: string[] = [];
    if (invasion) tags.push(invasion.label);
    if (isBox) tags.push("Baú de evento");
    if (/^Golden /.test(name)) tags.push("Golden");
    if ([275, 459, 295, 349, 361, 364, 362, 363].includes(num) || /^Illusion of Kundun/.test(name)) tags.push("Boss");

    const spawns: SpawnGroup[] = [];
    if (spawnMaps) {
      for (const [map, v] of spawnMaps) {
        const note = map === "Arena" ? "jaulas da Arena" : undefined;
        spawns.push({ map, mapNo: 0, areas: v.areas, qty: v.qty, event: v.event, note, spots: v.spots.slice(0, 6) });
      }
    }
    if (invasion) {
      for (const mp of invasion.maps) {
        if (!spawns.some((s) => s.map === mp)) spawns.push({ map: mp, mapNo: 0, areas: 0, qty: invasion.count, event: true, note: invasion.label, spots: [] });
      }
    }
    spawns.sort((a, b) => Number(a.event) - Number(b.event) || b.qty - a.qty || a.map.localeCompare(b.map));
    if (spawns.some((s) => s.event) && !tags.includes("Evento") && !invasion) tags.push("Evento");

    // Mapas de referência para os grupos de mapa
    const refMaps: { label: string; id: string | null }[] = [];
    if (spawnMaps) {
      for (const s of spawnR.rows) {
        if (s.mon !== m.id) continue;
        const map = maps.get(s.map);
        if (!map) continue;
        const label = mapName(map.name);
        if (!refMaps.some((r) => r.label === label)) refMaps.push({ label, id: s.map });
      }
    }
    if (invasion) {
      for (const mp of invasion.maps) {
        if (refMaps.some((r) => r.label === mp)) continue;
        const found = [...maps.entries()].find(([, v]) => mapName(v.name) === mp);
        refMaps.push({ label: mp, id: found ? found[0] : null });
      }
    }
    if (refMaps.length === 0) refMaps.push({ label: "", id: null });

    const specific = (monGroups.get(m.id) ?? []).map((id) => groups.get(id)).filter((g): g is GroupRow => Boolean(g));
    const specificIds = new Set(specific.map((g) => g.id));
    const questGroups = [...questOf.keys()].map((id) => groups.get(id)).filter((g): g is GroupRow => Boolean(g));

    const relevant = (g: GroupRow) => {
      if (g.mn !== null && level < g.mn) return false;
      if (g.mx !== null && level > g.mx) return false;
      if (g.monid && g.monid !== m.id) return false;
      return true;
    };

    type Prof = { maps: string[]; sig: string; profile: DropProfile };
    const profs: Prof[] = [];

    const computeProfile = (mapGroupIds: string[], extraQuest: GroupRow | null): { sig: string; profile: DropProfile } => {
      const maxDrops = Math.max(1, Number(m.maxd));
      let all: GroupRow[] = [...specific];
      if (ok !== 7) {
        for (const id of mapGroupIds) {
          const g = groups.get(id);
          if (g && relevant(g)) all.push(g);
        }
      }
      if (m.nozen) all = all.filter((g) => g.t !== 5);
      const guaranteed = all.filter((g) => g.chance >= 1);
      const chanceGroups = all.filter((g) => g.chance < 1);
      const total = chanceGroups.reduce((s, g) => s + g.chance, 0);
      const gUsed = Math.min(guaranteed.length, maxDrops);
      const rolls = Math.max(0, maxDrops - guaranteed.length);

      const entries = new Map<string, DropEntry>();
      const guaranteedNames: string[] = [];
      let money: number | null = null;
      let randomCount = 0, excellentCount = 0, jewelCount = 0;
      let randomChance = 0, excellentChance = 0, jewelChance = 0;

      const addEntry = (e: DropEntry) => {
        const k = e.item + "|" + e.kind + "|" + (e.quest ?? "");
        const prev = entries.get(k);
        if (prev) prev.chance = 1 - (1 - prev.chance / 100) * (1 - e.chance / 100), prev.chance *= 100;
        else entries.set(k, { ...e });
      };

      const handle = (g: GroupRow, pGroup: number, certain: boolean) => {
        const quest = questOf.get(g.id);
        const kindBase: DropKind = quest ? "quest" : specificIds.has(g.id) ? "monstro" : "mapa";
        const explicit = groupItems.get(g.id) ?? [];
        if (g.t === 5 && explicit.length === 0) {
          const p = certain ? 1 : pGroup;
          money = money === null ? p : 1 - (1 - money) * (1 - p);
          return;
        }
        if (explicit.length > 0) {
          const eligible = specificIds.has(g.id)
            ? explicit
            : explicit.filter((k) => { const it = items.get(k); return it ? canDrop(it, level) : false; });
          if (eligible.length === 0) return;
          for (const k of eligible) {
            const outKey = ensureItem(k, g.il, g.d);
            addEntry({
              item: outKey,
              chance: ((certain ? 1 : pGroup) / eligible.length) * 100,
              kind: kindBase,
              approx: eligible.length > 1,
              eligible: eligible.length,
              groupChance: (certain ? 1 : pGroup) * 100,
              quest,
              note: eligible.length > 1 ? "1 de " + eligible.length + " itens do grupo, sorteado por igual" : undefined,
            });
          }
          if (certain) guaranteedNames.push(g.d);
          return;
        }
        // grupos especiais sem itens explícitos
        let pool: string[] = [];
        let kind: DropKind = "aleatorio";
        if (g.t === 3) { pool = randomPool(level, false); kind = "aleatorio"; }
        else if (g.t === 4) { pool = randomPool(level, true); kind = "socket"; }
        else if (g.t === 2) { pool = level < excellentDelta ? [] : randomPool(level - excellentDelta, false).filter((k) => (items.get(k)?.sock ?? 0) === 0); kind = "excellent"; }
        else return;
        const p = certain ? 1 : pGroup;
        if (kind === "aleatorio") { randomChance = Math.max(randomChance, p * 100); randomCount = pool.length; }
        if (kind === "excellent") { excellentChance = Math.max(excellentChance, p * 100); excellentCount = pool.length; }
        void pool;
      };

      for (let i = 0; i < gUsed; i++) handle(guaranteed[i], 1, true);
      if (rolls > 0) {
        for (const g of chanceGroups) {
          const p = total > 1 ? g.chance / total : g.chance;
          // Jewel group: ItemType 6 com itens explícitos; tratado como explícito, marcado depois
          const before = new Set(entries.keys());
          handle(g, p, false);
          if (g.t === 6) {
            for (const [k, e] of entries) if (!before.has(k) || e.kind === "mapa") {
              if (g.d.toLowerCase().includes("jewel")) { e.kind = "joia"; }
            }
            jewelChance = Math.max(jewelChance, p * 100);
          }
        }
      }
      // múltiplos sorteios: probabilidade de sair ao menos uma vez
      if (rolls > 1) {
        for (const e of entries.values()) {
          const p = e.chance / 100;
          e.chance = (1 - Math.pow(1 - p, rolls)) * 100;
        }
        if (money !== null) money = 1 - Math.pow(1 - money, rolls);
      }
      const list = [...entries.values()].filter((e) => e.chance > 0);
      jewelCount = new Set(list.filter((e) => e.kind === "joia").map((e) => e.item)).size;
      const profile: DropProfile = {
        maps: [],
        rolls: maxDrops,
        level,
        guaranteed: guaranteedNames,
        entries: list.sort((a, b) => b.chance - a.chance),
        money: money === null ? null : money * 100,
        randomCount, excellentCount, jewelCount, randomChance, excellentChance, jewelChance,
      };
      const sig = JSON.stringify(list.map((e) => [e.item, e.chance.toFixed(6), e.kind])) + "|" + (money ?? -1).toFixed(6) + "|" + extraQuest;
      return { sig, profile };
    };

    for (const ref of refMaps) {
      const ids = ref.id ? mapGroups.get(ref.id) ?? [] : [];
      const { sig, profile } = computeProfile(ids, null);
      const existing = profs.find((p) => p.sig === sig);
      if (existing) { if (ref.label) existing.maps.push(ref.label); }
      else profs.push({ maps: ref.label ? [ref.label] : [], sig, profile });
    }
    for (const p of profs) p.profile.maps = p.maps;

    const dm: DropMonster = {
      n: num, name, level, hp: at.hp ?? null, maxDrops: Number(m.maxd), tags, spawns,
      profiles: profs.map((p) => p.profile),
    };
    monsters.push(dm);
  }

  const pools = { random: [] as string[][], socket: [] as string[][], excellent: [] as string[][] };
  for (let lvl = 0; lvl <= 255; lvl++) {
    const r = randomPool(lvl, false);
    const so = randomPool(lvl, true);
    const ex = lvl < excellentDelta ? [] : randomPool(lvl - excellentDelta, false).filter((k) => (items.get(k)?.sock ?? 0) === 0);
    for (const k of [...r, ...so, ...ex]) ensureItem(k, null, "");
    pools.random.push(r);
    pools.socket.push(so);
    pools.excellent.push(ex);
  }

  // Drops de quest: só enquanto a quest da classe está ativa. Recalcula o sorteio com o grupo da quest incluído.
  const quests: QuestDrop[] = [];
  for (const dm of monsters) {
    const mrow = monR.rows.find((x) => Number(x.num) === dm.n);
    if (!mrow) continue;
    const lvl = dm.level;
    const relevantQ = (g: GroupRow) => {
      if (g.mn !== null && lvl < g.mn) return false;
      if (g.mx !== null && lvl > g.mx) return false;
      if (g.monid && g.monid !== mrow.id) return false;
      return true;
    };
    const qs = [...questOf.keys()].map((id) => groups.get(id)).filter((g): g is GroupRow => Boolean(g) && relevantQ(g!));
    if (qs.length === 0) continue;
    const base = dm.profiles[0];
    if (!base) continue;
    const mapLabel = base.maps[0];
    const mapEntry = mapLabel ? [...maps.entries()].find(([, v]) => mapName(v.name) === mapLabel) : undefined;
    const mapIds = mapEntry ? mapGroups.get(mapEntry[0]) ?? [] : [];
    let all: GroupRow[] = (monGroups.get(mrow.id) ?? []).map((id) => groups.get(id)!).filter(Boolean);
    for (const id of mapIds) {
      const g = groups.get(id);
      if (g && relevantQ(g)) all.push(g);
    }
    if (mrow.nozen) all = all.filter((g) => g.t !== 5);
    const maxDrops = Math.max(1, Number(mrow.maxd));
    const guaranteed = all.filter((g) => g.chance >= 1).length;
    if (maxDrops - guaranteed <= 0) continue;
    for (const q of qs) {
      const withQ = [...all, q];
      const total = withQ.filter((g) => g.chance < 1).reduce((acc, g) => acc + g.chance, 0);
      const pq = total > 1 ? q.chance / total : q.chance;
      for (const k of groupItems.get(q.id) ?? []) {
        const outKey = ensureItem(k, q.il, q.d);
        quests.push({ monster: dm.n, item: outKey, quest: questOf.get(q.id) ?? "Quest", chance: pq * 100, maps: dm.spawns.map((sp) => sp.map) });
      }
    }
  }

  monsters.sort((a, b) => (a.level === 0 ? 999 : a.level) - (b.level === 0 ? 999 : b.level) || a.name.localeCompare(b.name));
  const mapList = [...new Set(monsters.flatMap((m) => m.spawns.map((s) => s.map)))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  return {
    generatedAt: new Date().toISOString(),
    rules: { gap, excellentDelta, baseMoney },
    items: catalogItems,
    monsters,
    maps: mapList,
    dungeon: DUNGEON,
    pools,
    quests,
    counts: { monsters: monsters.length, items: Object.keys(catalogItems).length, sources: 0 },
  };
}
