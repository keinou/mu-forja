"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type MeAccount = {
  id: string;
  loginName: string;
  email: string | null;
  vipTier: number;
  vipTierName: string;
  vipExpiresAt: string | null;
  jewelBank: { bless: number; soul: number; chaos: number; life: number; creation: number; zen: number };
  pendingDeliveries: number;
  characters: { id: string; name: string; className: string; level: number; resets: number }[];
};

type AuthState = {
  loading: boolean;
  account: MeAccount | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthState>({ loading: true, account: null, refresh: async () => {}, logout: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<MeAccount | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin" });
      const data = (await res.json()) as { authenticated: boolean; account: MeAccount | null };
      setAccount(data.authenticated ? data.account : null);
    } catch {
      setAccount(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    setAccount(null);
    window.location.href = "/";
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ loading, account, refresh, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}
