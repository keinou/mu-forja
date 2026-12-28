import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { findProduct, purchaseBlockReason } from "@/lib/payments/catalog";
import { getPaymentProvider } from "@/lib/payments/provider";
import { accountStoreState, attachCharge, insertPendingOrder, markOrderFailed } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) return NextResponse.json({ message: "Entre na sua conta para comprar." }, { status: 401 });

  let body: { productCode?: unknown } = {};
  try {
    body = (await req.json()) as { productCode?: unknown };
  } catch {
    body = {};
  }
  const product = findProduct(body.productCode);
  if (!product) return NextResponse.json({ message: "Produto inválido." }, { status: 400 });

  try {
    const state = await accountStoreState(session.accountId);
    const blocked = purchaseBlockReason(product.code, state.purchasedVaults);
    if (blocked) return NextResponse.json({ message: blocked }, { status: 409 });

    const provider = getPaymentProvider();
    const order = await insertPendingOrder({
      accountId: session.accountId,
      productCode: product.code,
      productName: product.name,
      amountCents: product.amountCents,
      provider: provider.name,
    });
    try {
      const charge = await provider.createPixCharge({ orderId: order.id, amountCents: product.amountCents, description: product.name });
      const saved = await attachCharge(order.id, charge.providerRef, charge.pixCode);
      return NextResponse.json({ order: saved, pixCode: charge.pixCode, providerMode: provider.name, simulated: provider.simulated });
    } catch (e) {
      await markOrderFailed(order.id);
      throw e;
    }
  } catch (e) {
    console.error("store checkout error", e);
    return NextResponse.json({ message: "Não foi possível gerar o PIX agora. Tente novamente." }, { status: 503 });
  }
}
