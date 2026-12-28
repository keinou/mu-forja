export type ClassFamily = "dw" | "dk" | "elf" | "mg" | "dl" | "sum" | "rf";

export const classFamilies: { id: ClassFamily | "all"; label: string; classes: string[] }[] = [
  { id: "all", label: "Todas", classes: [] },
  { id: "dw", label: "Dark Wizard", classes: ["Dark Wizard", "Soul Master", "Grand Master"] },
  { id: "dk", label: "Dark Knight", classes: ["Dark Knight", "Blade Knight", "Blade Master"] },
  { id: "elf", label: "Elf", classes: ["Fairy Elf", "Muse Elf", "High Elf"] },
  { id: "mg", label: "Magic Gladiator", classes: ["Magic Gladiator", "Duel Master"] },
  { id: "dl", label: "Dark Lord", classes: ["Dark Lord", "Lord Emperor"] },
  { id: "sum", label: "Summoner", classes: ["Summoner", "Bloody Summoner", "Dimension Master"] },
  { id: "rf", label: "Rage Fighter", classes: ["Rage Fighter", "Fist Master"] },
];

const ptNames: Record<string, string> = {
  "Dark Wizard": "Dark Wizard",
  "Soul Master": "Soul Master",
  "Grand Master": "Grand Master",
  "Dark Knight": "Dark Knight",
  "Blade Knight": "Blade Knight",
  "Blade Master": "Blade Master",
  "Fairy Elf": "Fairy Elf",
  "Muse Elf": "Muse Elf",
  "High Elf": "High Elf",
  "Magic Gladiator": "Magic Gladiator",
  "Duel Master": "Duel Master",
  "Dark Lord": "Dark Lord",
  "Lord Emperor": "Lord Emperor",
  "Summoner": "Summoner",
  "Bloody Summoner": "Bloody Summoner",
  "Dimension Master": "Dimension Master",
  "Rage Fighter": "Rage Fighter",
  "Fist Master": "Fist Master",
};

/** OpenMU guarda nomes localizados: "Dark Wizard||de=...||@src=...". */
export function cleanClassName(raw: string | null | undefined): string {
  if (!raw) return "Desconhecida";
  const first = raw.split("||")[0]?.trim() || raw;
  return ptNames[first] ?? first;
}

export function familyOf(className: string): ClassFamily | "other" {
  for (const f of classFamilies) {
    if (f.id !== "all" && f.classes.includes(className)) return f.id;
  }
  return "other";
}

export const familyGlyph: Record<string, string> = {
  dw: "✦",
  dk: "⚔",
  elf: "➶",
  mg: "✧",
  dl: "♛",
  sum: "☾",
  rf: "✊",
  other: "◆",
};
