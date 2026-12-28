export const UNKNOWN_ITEM = "/images/items/unknown-item.svg";

export function spriteUrl(group: number, number: number): string {
  if (!Number.isFinite(group) || !Number.isFinite(number) || group < 0 || number < 0) return UNKNOWN_ITEM;
  return "/images/items/muemu_season_6/" + group + "-" + number + ".jpg";
}

export type MuItem = {
  slot?: number;
  name: string;
  level: number;
  group: number;
  number: number;
  width?: number;
  height?: number;
  durability?: number;
  maxDurability?: number;
  skill?: boolean;
  luck?: boolean;
  optionLevel?: number;
  excellentCount?: number;
  ancient?: boolean;
  sockets?: number;
  lines?: { text: string; kind: string }[];
  summary?: string;
};

export function itemTone(it: MuItem): string {
  const jewel =
    (it.group === 14 && [13, 14, 16, 22, 31, 41, 42].includes(it.number)) ||
    (it.group === 12 && it.number === 15);
  const special = it.group === 13 && [0, 1, 2, 3, 37].includes(it.number);
  if (jewel || special) return "mu-gold";
  if (it.ancient) return "mu-ancient";
  if ((it.excellentCount ?? 0) > 0) return "mu-exc";
  if (it.level >= 7 || it.luck || (it.optionLevel ?? 0) > 0) return "mu-blue";
  return "mu-white";
}

export function itemRarityClass(it: MuItem): string {
  const jewel =
    (it.group === 14 && [13, 14, 16, 22, 31, 41, 42].includes(it.number)) ||
    (it.group === 12 && it.number === 15);
  const special = it.group === 13 && [0, 1, 2, 3, 37].includes(it.number);
  if (jewel || special) return "rar-gold";
  if (it.ancient) return "rar-ancient";
  if ((it.excellentCount ?? 0) > 0) return "rar-exc";
  if (it.level >= 7 || it.luck || (it.optionLevel ?? 0) > 0) return "rar-blue";
  return "rar-normal";
}
