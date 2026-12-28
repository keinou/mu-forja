import type { PoolClient } from "pg";
import { getPool } from "@/lib/db";
import { findProduct, type ProductCode } from "@/lib/payments/catalog";

export type OrderStatus = "pending" | "paid" | "failed" | "canceled";

export type PaymentOrder = {
  id: string;
  accountId: string;
  productCode: string;
  productName: string;
  amountCents: number;
  currency: string;
  provider: string;
  providerRef: string | null;
  pixCode: string | null;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  fulfilledAt: string | null;
};

export type AccountStoreState = {
  isVip: boolean;
  vipExpiresAt: string | null;
  purchasedVaults: number;
  maxWritableVaults: number;
};

type OrderRow = {
  id: string;
  account_id: string;
  product_code: string;
  product_name: string;
  amount_cents: number;
  currency: string;
  provider: string;
  provider_ref: string | null;
  pix_code: string | null;
  status: string;
  created_at: Date;
  paid_at: Date | null;
  fulfilled_at: Date | null;
};

const ORDER_COLUMNS =
  "id, account_id, product_code, product_name, amount_cents, currency, provider, provider_ref, pix_code, status, created_at, paid_at, fulfilled_at";

function iso(d: Date | null | undefined): string | null {
  return d ? new Date(d).toISOString() : null;
}

export function mapOrder(r: OrderRow): PaymentOrder {
  return {
    id: r.id,
    accountId: r.account_id,
    productCode: r.product_code,
    productName: r.product_name,
    amountCents: Number(r.amount_cents),
    currency: r.currency,
    provider: r.provider,
    providerRef: r.provider_ref,
    pixCode: r.pix_code,
    status: (["pending", "paid", "failed", "canceled"].includes(r.status) ? r.status : "pending") as OrderStatus,
    createdAt: new Date(r.created_at).toISOString(),
    paidAt: iso(r.paid_at),
    fulfilledAt: iso(r.fulfilled_at),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

async function readState(client: PoolClient, accountId: string): Promise<AccountStoreState> {
  const vip = await client.query<{ tier: number; expires_at: Date | null }>(
    "SELECT tier, expires_at FROM custom.account_vip WHERE account_id = $1",
    [accountId],
  );
  const vault = await client.query<{ purchased_vaults: number }>(
    "SELECT purchased_vaults FROM custom.account_active_vault WHERE account_id = $1",
    [accountId],
  );
  const row = vip.rows[0];
  const expires = row?.expires_at ? new Date(row.expires_at) : null;
  const active = Boolean(row && Number(row.tier) >= 1 && (!expires || expires.getTime() > Date.now()));
  const purchasedVaults = Math.max(0, Math.min(2, Number(vault.rows[0]?.purchased_vaults ?? 0)));
  return {
    isVip: active,
    vipExpiresAt: active && expires ? expires.toISOString() : active ? null : expires ? expires.toISOString() : null,
    purchasedVaults,
    maxWritableVaults: 1 + purchasedVaults + (active ? 2 : 0),
  };
}

export async function accountStoreState(accountId: string): Promise<AccountStoreState> {
  const client = await getPool().connect();
  try {
    return await readState(client, accountId);
  } finally {
    client.release();
  }
}

export async function recentOrders(accountId: string, limit = 10): Promise<PaymentOrder[]> {
  const { rows } = await getPool().query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM custom.payment_order WHERE account_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [accountId, limit],
  );
  return rows.map(mapOrder);
}

export async function getOrder(orderId: string): Promise<PaymentOrder | null> {
  if (!isUuid(orderId)) return null;
  const { rows } = await getPool().query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM custom.payment_order WHERE id = $1`, [orderId]);
  return rows[0] ? mapOrder(rows[0]) : null;
}

export async function insertPendingOrder(input: {
  accountId: string;
  productCode: ProductCode;
  productName: string;
  amountCents: number;
  provider: string;
}): Promise<PaymentOrder> {
  const { rows } = await getPool().query<OrderRow>(
    `INSERT INTO custom.payment_order (account_id, product_code, product_name, amount_cents, currency, provider, status)
     VALUES ($1, $2, $3, $4, 'BRL', $5, 'pending')
     RETURNING ${ORDER_COLUMNS}`,
    [input.accountId, input.productCode, input.productName, input.amountCents, input.provider],
  );
  return mapOrder(rows[0]);
}

export async function attachCharge(orderId: string, providerRef: string, pixCode: string): Promise<PaymentOrder> {
  const { rows } = await getPool().query<OrderRow>(
    `UPDATE custom.payment_order SET provider_ref = $2, pix_code = $3 WHERE id = $1 RETURNING ${ORDER_COLUMNS}`,
    [orderId, providerRef, pixCode],
  );
  return mapOrder(rows[0]);
}

export async function markOrderFailed(orderId: string): Promise<void> {
  await getPool().query("UPDATE custom.payment_order SET status = 'failed' WHERE id = $1 AND status = 'pending'", [orderId]);
}

export type FulfillResult =
  | { ok: true; alreadyFulfilled: boolean; order: PaymentOrder; state: AccountStoreState; note: string | null }
  | { ok: false; reason: "not_found" | "not_payable"; order: PaymentOrder | null };

/**
 * Confirma e entrega um pedido de forma idempotente dentro de uma transação.
 * Chamar duas vezes (ex.: webhook repetido) não entrega o produto duas vezes.
 */
export async function fulfillPaymentOrder(orderId: string): Promise<FulfillResult> {
  if (!isUuid(orderId)) return { ok: false, reason: "not_found", order: null };
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<OrderRow>(
      `SELECT ${ORDER_COLUMNS} FROM custom.payment_order WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return { ok: false, reason: "not_found", order: null };
    }
    if (row.fulfilled_at) {
      const state = await readState(client, row.account_id);
      await client.query("COMMIT");
      return { ok: true, alreadyFulfilled: true, order: mapOrder(row), state, note: null };
    }
    if (row.status === "canceled" || row.status === "failed") {
      await client.query("ROLLBACK");
      return { ok: false, reason: "not_payable", order: mapOrder(row) };
    }

    // Serializa entregas simultâneas da mesma conta (ex.: dois pedidos de baú pagos juntos).
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["payment:" + row.account_id]);

    const product = findProduct(row.product_code);
    let note: string | null = null;

    if (product?.code === "vip_30d") {
      await client.query(
        `INSERT INTO custom.account_vip (account_id, tier, expires_at, updated_at)
         VALUES ($1, 1, NOW() + interval '30 days', NOW())
         ON CONFLICT (account_id) DO UPDATE
           SET tier = 1,
               expires_at = GREATEST(NOW(), COALESCE(custom.account_vip.expires_at, NOW())) + interval '30 days',
               updated_at = NOW()`,
        [row.account_id],
      );
    } else if (product?.code === "extra_vault_1" || product?.code === "extra_vault_2") {
      const current = await client.query<{ purchased_vaults: number }>(
        "SELECT purchased_vaults FROM custom.account_active_vault WHERE account_id = $1 FOR UPDATE",
        [row.account_id],
      );
      const owned = Number(current.rows[0]?.purchased_vaults ?? 0);
      const target = product.code === "extra_vault_1" ? 1 : 2;
      if (owned >= target) {
        note = "Baú já estava liberado nesta conta; nenhum baú adicional foi concedido.";
      }
      await client.query(
        `INSERT INTO custom.account_active_vault (account_id, active_vault, purchased_vaults, updated_at)
         VALUES ($1, 1, $2, NOW())
         ON CONFLICT (account_id) DO UPDATE
           SET purchased_vaults = LEAST(2, GREATEST(custom.account_active_vault.purchased_vaults, EXCLUDED.purchased_vaults)),
               updated_at = NOW()`,
        [row.account_id, target],
      );
    } else {
      note = "Produto desconhecido; pedido marcado como pago sem entrega automática.";
    }

    const updated = await client.query<OrderRow>(
      `UPDATE custom.payment_order
         SET status = 'paid', paid_at = COALESCE(paid_at, NOW()), fulfilled_at = NOW()
       WHERE id = $1
       RETURNING ${ORDER_COLUMNS}`,
      [orderId],
    );
    const state = await readState(client, row.account_id);
    await client.query("COMMIT");
    return { ok: true, alreadyFulfilled: false, order: mapOrder(updated.rows[0]), state, note };
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    client.release();
  }
}

/** Marca um pedido pendente como falho/cancelado (usado por webhooks). Não mexe em pedidos já entregues. */
export async function closePendingOrder(orderId: string, status: "failed" | "canceled"): Promise<PaymentOrder | null> {
  if (!isUuid(orderId)) return null;
  const { rows } = await getPool().query<OrderRow>(
    `UPDATE custom.payment_order SET status = $2 WHERE id = $1 AND fulfilled_at IS NULL AND status = 'pending' RETURNING ${ORDER_COLUMNS}`,
    [orderId, status],
  );
  return rows[0] ? mapOrder(rows[0]) : getOrder(orderId);
}

export async function findOrderByProviderRef(provider: string, providerRef: string): Promise<PaymentOrder | null> {
  const { rows } = await getPool().query<OrderRow>(
    `SELECT ${ORDER_COLUMNS} FROM custom.payment_order WHERE provider = $1 AND provider_ref = $2 ORDER BY created_at DESC LIMIT 1`,
    [provider, providerRef],
  );
  return rows[0] ? mapOrder(rows[0]) : null;
}
