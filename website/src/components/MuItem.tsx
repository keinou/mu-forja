"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Season 6 item sprites imported from iwebbg/muonline-web-laravel (MIT, Copyright (c) 2026 InterWeb Ltd.).
 * See public/images/ATTRIBUTION.md. Files are named {Group}-{Number}.jpg; level does not change the file.
 */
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

export function MuItemSprite({
  group,
  number,
  level,
  className,
  alt,
}: {
  group: number;
  number: number;
  level?: number;
  width?: number;
  height?: number;
  className?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = failed ? UNKNOWN_ITEM : spriteUrl(group, number);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt ?? ""}
      data-level={level ?? 0}
      className={"mu-sprite" + (className ? " " + className : "")}
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

export function MuItemTooltip({ item, style }: { item: MuItem; style?: CSSProperties }) {
  const tone = itemTone(item);
  const prefix = item.ancient ? "Ancient " : (item.excellentCount ?? 0) > 0 ? "Excellent " : "";
  const lines = item.lines ?? [];
  return (
    <div className={"mu-tip " + itemRarityClass(item)} role="tooltip" style={style}>
      <div className={"mu-tip-name " + tone}>
        {prefix}
        {item.name}
        {item.level > 0 ? " +" + item.level : ""}
      </div>
      {typeof item.durability === "number" ? (
        <div className="mu-tip-line mu-tip-dur">
          Durabilidade: [{Math.round(item.durability)}
          {item.maxDurability ? "/" + Math.round(item.maxDurability) : ""}]
        </div>
      ) : null}
      {item.skill ? <div className="mu-tip-line mu-skill">Skill</div> : null}
      {item.luck ? <div className="mu-tip-line mu-blue">Luck (chance de dano crítico +5%)</div> : null}
      {(item.optionLevel ?? 0) > 0 && !lines.some((l) => l.kind === "option") ? (
        <div className="mu-tip-line mu-blue">Opção adicional +{(item.optionLevel ?? 0) * 4}</div>
      ) : null}
      {lines.map((l, i) => (
        <div
          key={i}
          className={
            "mu-tip-line " +
            (l.kind === "excellent"
              ? "mu-exc"
              : l.kind === "ancient"
                ? "mu-ancient"
                : l.kind === "socket"
                  ? "mu-socket"
                  : "mu-blue")
          }
        >
          {l.text}
        </div>
      ))}
      {item.summary && lines.length === 0 ? <div className="mu-tip-line mu-blue">{item.summary}</div> : null}
      {(item.sockets ?? 0) > 0 && !lines.some((l) => l.kind === "socket") ? (
        <div className="mu-tip-line mu-socket">Sockets: {item.sockets}</div>
      ) : null}
    </div>
  );
}

/**
 * Hover wrapper that renders the MU tooltip in a fixed viewport portal on document.body.
 * This guarantees overflow:hidden on slots NEVER clips tooltips and tooltips NEVER stretch grid cells.
 */
export function MuItemHover({
  item,
  children,
  className,
}: {
  item: MuItem;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  function openTip() {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const pad = 140;
    const clampedX = Math.max(pad, Math.min(window.innerWidth - pad, cx));
    const below = r.top < 190;
    setPos({ left: clampedX, top: below ? r.bottom + 8 : r.top - 8, below });
  }

  function closeTip() {
    setPos(null);
  }

  return (
    <div
      ref={ref}
      className={"mu-hover" + (className ? " " + className : "")}
      onMouseEnter={openTip}
      onMouseLeave={closeTip}
      onFocus={openTip}
      onBlur={closeTip}
    >
      {children}
      {mounted && pos
        ? createPortal(
            <MuItemTooltip
              item={item}
              style={{
                position: "fixed",
                left: pos.left,
                top: pos.top,
                transform: pos.below ? "translate(-50%, 0)" : "translate(-50%, -100%)",
                zIndex: 9999,
              }}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
