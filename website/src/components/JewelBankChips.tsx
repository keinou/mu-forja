export type Bank = { bless: number; soul: number; chaos: number; life: number; creation: number; zen: number };

const items: { key: keyof Bank; label: string; cls: string }[] = [
  { key: "bless", label: "Bless", cls: "j-bless" },
  { key: "soul", label: "Soul", cls: "j-soul" },
  { key: "chaos", label: "Chaos", cls: "j-chaos" },
  { key: "life", label: "Life", cls: "j-life" },
  { key: "creation", label: "Creation", cls: "j-creation" },
  { key: "zen", label: "Zen", cls: "j-zen" },
];

export function JewelBankChips({ bank, compact = false }: { bank: Bank; compact?: boolean }) {
  return (
    <div className={compact ? "jewel-chips compact" : "jewel-chips"}>
      {items.map((it) => (
        <span key={it.key} className={"jewel-chip " + it.cls}>
          <i aria-hidden="true" />
          <small>{it.label}</small>
          <b>{Number(bank[it.key] ?? 0).toLocaleString("pt-BR")}</b>
        </span>
      ))}
    </div>
  );
}
