import { timingSafeEqual } from "crypto";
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

/**
 * Webhook genérico de pagamentos.
 *
 * Segurança: se PAYMENT_WEBHOOK_SECRET estiver definido, exige o mesmo valor em
 *   Authorization: Bearer <secret>  ou  x-webhook-secret: <secret>  ou  ?secret=<secret>.
 * Se não estiver definido, só aceita chamadas enquanto PAYMENT_PROVIDER=simulated.
 *
 * Corpo aceito (normalizado; adapte o payload do gateway aqui quando plugar um real):
 *   { "orderId": "<uuid>" }                       -> nosso id do pedido
 *   { "providerRef": "<id no gateway>", "provider": "mercadopago" }
 *   { "status": "paid" | "failed" | "canceled" }  -> padrão "paid"
 *
 * Mercado Pago envia { type: "payment", data: { id } }: nesse caso é preciso consultar
 * o pagamento na API do gateway para obter o external_reference (= nosso orderId).
 */
function secretOk(req: Request): boolean {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return providerMode() === "simulated";
  const url = new URL(req.url);
  const auth = req.headers.get("authorization") ?? "";
  const given = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : req.headers.get("x-webhook-secret") ?? url.searchParams.get("secret") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!secretOk(req)) return NextResponse.json({ message: "Não autorizado." }, { status: 401 });

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: "JSON inválido." }, { status: 400 });
  }

  try {
    let orderId: string | null = isUuid(body.orderId) ? body.orderId : isUuid(body.external_reference) ? (body.external_reference as string) : null;
    if (!orderId && typeof body.providerRef === "string") {
      const provider = typeof body.provider === "string" ? body.provider : providerMode();
      orderId = (await findOrderByProviderRef(provider, body.providerRef))?.id ?? null;
    }
    if (!orderId) {
      // Eventos que não conseguimos mapear são confirmados com 200 para o gateway não reenviar em loop.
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
      return NextResponse.json({ received: true, handled: false, reason: result.reason }, { status: result.reason === "not_found" ? 404 : 409 });
    }
    return NextResponse.json({ received: true, handled: true, alreadyFulfilled: result.alreadyFulfilled, order: result.order });
  } catch (e) {
    console.error("payment webhook error", e);
    return NextResponse.json({ message: "Erro ao processar webhook." }, { status: 500 });
  }
}
