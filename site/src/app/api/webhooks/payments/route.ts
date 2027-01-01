import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import {
  closePendingOrder,
  findOrderByProviderRef,
  fulfillPaymentOrder,
  getOrder,
  isUuid,
} from "@/lib/payments/orders";
import { providerMode } from "@/lib/payments/provider";

export const dynamic = "force-dynamic";

function safeEquals(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, "utf8");
  const b = Buffer.from(bStr, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Webhook de pagamentos (fail-closed).
 * Exige PAYMENT_WEBHOOK_SECRET configurado e aceita:
 * - x-webhook-signature: sha256=<hmac_hex_do_raw_body>
 * - Authorization: Bearer <secret>
 * - x-webhook-secret: <secret>
 */
function verifyWebhookAuth(req: Request, rawBody: string): { ok: boolean; status: number } {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return { ok: false, status: 503 };
  }

  const sigHeader = req.headers.get("x-webhook-signature")?.trim() ?? "";
  if (sigHeader) {
    const provided = sigHeader.toLowerCase().startsWith("sha256=") ? sigHeader.slice(7).trim() : sigHeader;
    const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    if (safeEquals(provided.toLowerCase(), expected.toLowerCase())) {
      return { ok: true, status: 200 };
    }
    return { ok: false, status: 401 };
  }

  const auth = req.headers.get("authorization")?.trim() ?? "";
  const given = auth.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : (req.headers.get("x-webhook-secret")?.trim() ?? "");

  if (given && safeEquals(given, secret)) {
    return { ok: true, status: 200 };
  }
  return { ok: false, status: 401 };
}

export async function POST(req: Request) {
  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ message: "Corpo inválido." }, { status: 400 });
  }

  const authCheck = verifyWebhookAuth(req, rawBody);
  if (!authCheck.ok) {
    return NextResponse.json(
      { message: authCheck.status === 503 ? "Webhook não configurado." : "Não autorizado." },
      { status: authCheck.status },
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: "JSON inválido." }, { status: 400 });
  }

  try {
    let orderId: string | null = isUuid(body.orderId)
      ? body.orderId
      : isUuid(body.external_reference)
        ? (body.external_reference as string)
        : null;
    if (!orderId && typeof body.providerRef === "string") {
      const provider = typeof body.provider === "string" ? body.provider : providerMode();
      orderId = (await findOrderByProviderRef(provider, body.providerRef))?.id ?? null;
    }
    if (!orderId) {
      return NextResponse.json({ received: true, handled: false, message: "Pedido não identificado." });
    }

    const status = typeof body.status === "string" ? body.status.toLowerCase() : "paid";
    if (status === "failed" || status === "canceled" || status === "cancelled") {
      const order = await closePendingOrder(orderId, status === "failed" ? "failed" : "canceled");
      return NextResponse.json({ received: true, handled: Boolean(order), order });
    }
    if (status !== "paid" && status !== "approved") {
      const order = await getOrder(orderId);
      return NextResponse.json({ received: true, handled: false, order });
    }

    const result = await fulfillPaymentOrder(orderId);
    if (!result.ok) {
      return NextResponse.json(
        { received: true, handled: false, reason: result.reason },
        { status: result.reason === "not_found" ? 404 : 409 },
      );
    }
    return NextResponse.json({
      received: true,
      handled: true,
      alreadyFulfilled: result.alreadyFulfilled,
      order: result.order,
    });
  } catch (e) {
    console.error("payment webhook error", e);
    return NextResponse.json({ message: "Erro ao processar webhook." }, { status: 500 });
  }
}
