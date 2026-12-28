export type ServerStatus = {
  online: boolean;
  players: number;
  state: string;
};

export async function fetchServerStatus(): Promise<ServerStatus> {
  const base = process.env.OPENMU_ADMIN_URL ?? "http://localhost";
  try {
    const res = await fetch(`${base}/api/status`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { online: false, players: 0, state: "Offline" };
    const data = (await res.json()) as { state?: string; players?: number };
    const online = (data.state ?? "").toLowerCase() === "online";
    return { online, players: Number(data.players) || 0, state: online ? "Online" : (data.state ?? "Offline") };
  } catch {
    return { online: false, players: 0, state: "Offline" };
  }
}
