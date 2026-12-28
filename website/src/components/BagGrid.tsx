"use client";

import { itemRarityClass, MuItemHover, MuItemSprite } from "@/components/MuItem";
import type { SellableItem } from "@/components/SellPanel";

/** Grade 8×8 da mochila (slots 12..75) com contenção estrita W×H e itens clicáveis para anunciar. */
export function BagGrid({
  items,
  selectedId,
  onSelect,
  start = 12,
  count = 64,
  numbered = true,
}: {
  items: SellableItem[];
  selectedId?: string | null;
  onSelect?: (item: SellableItem) => void;
  start?: number;
  count?: number;
  numbered?: boolean;
}) {
  const cols = 8;
  const rows = Math.ceil(count / cols);
  const inRange = items.filter((it) => it.slot >= start && it.slot < start + count);

  return (
    <div className="inv-frame">
      <div
        className="inv-grid"
        style={{
          gridTemplateColumns: "repeat(" + cols + ", var(--inv-cell))",
          gridTemplateRows: "repeat(" + rows + ", var(--inv-cell))",
        }}
      >
        {Array.from({ length: count }, (_, i) => {
          const col = (i % cols) + 1;
          const row = Math.floor(i / cols) + 1;
          return (
            <div key={"c" + i} className="inv-cell" style={{ gridColumn: col, gridRow: row }}>
              {numbered ? <span className="inv-num">{i + 1}</span> : null}
            </div>
          );
        })}

        {inRange.map((it) => {
          const idx = it.slot - start;
          const col = (idx % cols) + 1;
          const row = Math.floor(idx / cols) + 1;
          const w = Math.max(1, Math.min(it.width || 1, cols - col + 1));
          const h = Math.max(1, Math.min(it.height || 1, rows - row + 1));
          const selected = Boolean(selectedId && it.id === selectedId);
          const rarity = itemRarityClass(it);
          const style = {
            gridColumn: col + " / span " + w,
            gridRow: row + " / span " + h,
          };

          const inner = (
            <MuItemHover item={it} className="inv-hover">
              <MuItemSprite group={it.group} number={it.number} level={it.level} alt={it.name} />
              {it.level > 0 ? <span className="inv-lvl">+{it.level}</span> : null}
            </MuItemHover>
          );

          if (!onSelect) {
            return (
              <div
                key={it.id ?? it.slot + "-" + it.name}
                className={"inv-item " + rarity}
                data-slot={numbered ? idx + 1 : it.slot}
                style={style}
              >
                {inner}
              </div>
            );
          }

          return (
            <button
              key={it.id ?? it.slot + "-" + it.name}
              type="button"
              className={"inv-item inv-pick " + rarity + (selected ? " selected" : "")}
              data-slot={numbered ? idx + 1 : it.slot}
              style={style}
              aria-pressed={selected}
              aria-label={"Selecionar " + it.name + (it.level > 0 ? " +" + it.level : "") + " para anunciar"}
              onClick={() => onSelect(it)}
            >
              {inner}
            </button>
          );
        })}
      </div>
    </div>
  );
}
