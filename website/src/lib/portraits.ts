const PORTRAIT: Record<string, string> = {
  dw: "dark-wizard",
  dk: "dark-knight",
  elf: "elf",
  mg: "magic-gladiator",
  dl: "dark-lord",
  sum: "summoner",
  rf: "rage-fighter",
};

/** Retrato da classe (iwebbg/muonline-web-laravel, MIT). */
export function portraitFor(family: string): string {
  return "/images/characters/muonline-web-" + (PORTRAIT[family] ?? "dark-knight") + ".webp";
}
