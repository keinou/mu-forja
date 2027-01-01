export const COLLECTION_CAPS = {
  def: 150,
  hp: 300,
  dmg: 80,
} as const;

export const TIER_MULT = [1.0, 1.5, 2.0, 2.5, 3.0] as const;

export const COLLECTION_CATEGORIES: { id: string; label: string }[] = [
  { id: "espadas", label: "Espadas" },
  { id: "luvasrf", label: "Luvas RF" },
  { id: "machados", label: "Machados" },
  { id: "macas", label: "Maças" },
  { id: "lancas", label: "Lanças" },
  { id: "arcos", label: "Arcos" },
  { id: "cajados", label: "Cajados" },
  { id: "escudos", label: "Escudos" },
  { id: "elmos", label: "Elmos" },
  { id: "peitos", label: "Armaduras" },
  { id: "calcas", label: "Calças" },
  { id: "luvas", label: "Luvas" },
  { id: "botas", label: "Botas" },
  { id: "asa1", label: "Asas N1" },
  { id: "asa2", label: "Asas N2" },
  { id: "asa3", label: "Asas N3" },
  { id: "pets", label: "Pets" },
  { id: "joias", label: "Joias" },
];

export type CollectionEntry = {
  id: number;
  group: number;
  number: number;
  name: string;
  category: string;
  maxTier: number;
  kind: string;
  baseWeight: number;
};

export type CollectionSet = {
  id: number;
  name: string;
  setType: "normal" | "ancient";
  bonusDef: number;
  bonusHp: number;
  pieces: number[];
};

export type CollectionCatalog = {
  entries: CollectionEntry[];
  sets: CollectionSet[];
  categoryCounts: Record<string, number>;
  normalSetCount: number;
  ancientSetCount: number;
};

export type AccountCollectionSummary = {
  registeredCount: number;
  totalEntries: number;
  normalSetsDone: number;
  ancientSetsDone: number;
  categoriesCompleted: number;
  bonusDef: number;
  bonusHp: number;
  bonusDmg: number;
  rawDef: number;
  rawHp: number;
  rawDmg: number;
  tiers: Record<number, number>;
};
