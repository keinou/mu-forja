"use client";

import { useEffect, useState } from "react";

export function AnimatedCounter({
  value,
  duration = 750,
}: {
  value: number;
  duration?: number;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setDisplay(value);
      return;
    }

    let start: number | null = null;
    const from = 0;
    const to = value;
    let raf = 0;

    function tick(ts: number) {
      if (start === null) start = ts;
      const p = Math.min(1, (ts - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    }

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <>{display.toLocaleString("pt-BR")}</>;
}
