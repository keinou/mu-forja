import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { providerMode } from "@/lib/payments/provider";
import { fulfillPaymentOrder, getOrder, isUuid, recentOrders } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";

function isAdminLogin(loginName: string): boolean {
  const raw = process.env.ADMIN_LOGIN_NAMES ?? "";
  const allowed = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(loginName.toLowerCase());
}

export async function POST(req: Request) {
  if (process.env.ALLOW_SIMULATED_PAYMENT_CONFIRM !== "true" || providerMode() !== "simulated") {
    return NextResponse.json(
      { message: "A confirmação simulada de pagamento está desabilitada." },
      { status: 403 },
    );
  }

  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ message: "Entre na sua conta para confirmar o pagamento." }, { status: 401 });
  }
  if (!isAdminLogin(session.loginName)) {
    return NextResponse.json(
      { message: "A confirmação simulada é restrita a administradores." },
      { status: 403 },
    );
  }

  let body: { orderId?: unknown } = {};
  try {
    body = (await req.json()) as { orderId?: unknown };
  } catch {
    body = {};
  }
  if (!isUuid(body.orderId)) return NextResponse.json({ message: "Pedido inválido." }, { status: 400 });

  try {
    const existing = await getOrder(body.orderId);
    if (!existing || existing.accountId !== session.accountId) {
      return NextResponse.json({ message: "Pedido não encontrado." }, { status: 404 });
    }
    if (existing.provider !== "simulated") {
      return NextResponse.json({ message: "Este pedido não é de teste." }, { status: 403 });
    }
    const result = await fulfillPaymentOrder(existing.id);
    if (!result.ok) {
      return NextResponse.json(
        { message: result.reason === "not_found" ? "Pedido não encontrado." : "Este pedido foi cancelado ou falhou." },
        { status: result.reason === "not_found" ? 404 : 409 },
      );
    }
    const orders = await recentOrders(session.accountId, 10);
    return NextResponse.json({
      order: result.order,
      alreadyFulfilled: result.alreadyFulfilled,
      note: result.note,
      ...result.state,
      orders,
    });
  } catch (e) {
    console.error("store simulate-confirm error", e);
    return NextResponse.json({ message: "Não foi possível confirmar o pagamento agora." }, { status: 503 });
  }
}
