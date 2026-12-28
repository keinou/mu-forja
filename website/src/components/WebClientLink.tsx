"use client";

import type { ReactNode } from "react";
import { useWebClientUrl } from "./WebClientUrl";

/** Link para o client web que acompanha o host usado para abrir o site (localhost ou IP da LAN). */
export function WebClientLink({ className, children }: { className?: string; children: ReactNode }) {
  const href = useWebClientUrl();
  return (
    <a className={className} href={href}>
      {children}
    </a>
  );
}
