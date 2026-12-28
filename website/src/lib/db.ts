import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __openmuPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!global.__openmuPool) {
    global.__openmuPool = new Pool({
      connectionString: process.env.DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5432/openmu",
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return global.__openmuPool;
}
