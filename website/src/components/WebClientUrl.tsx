"use client";

import { createContext, useContext, type ReactNode } from "react";

const Ctx = createContext<string>("http://localhost:5173/online");

export function WebClientUrlProvider({ url, children }: { url: string; children: ReactNode }) {
  return <Ctx.Provider value={url}>{children}</Ctx.Provider>;
}

export function useWebClientUrl() {
  return useContext(Ctx);
}
