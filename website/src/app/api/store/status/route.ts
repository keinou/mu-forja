import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { STORE_PRODUCTS } from "@/lib/payments/catalog";
import { providerMode } from "@/lib/payments/provider";
import { accountStoreState, recentOrders } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const mode = providerMode();
  const base = { products: STORE_PRODUCTS, providerMode: mode, simulated: mode === "simulated" };
  const session = getSessionFromRequest(req);
  if (!session) return NextResponse.json({ ...base, loggedIn: false });
  try {
    const [state, orders] = await Promise.all([accountStoreState(session.accountId), recentOrders(session.accountId, 10)]);
    return NextResponse.json({
      ...base,
      loggedIn: true,
      accountName: session.loginName,
      ...state,
      orders,
    });
  } catch (e) {
    console.error("store status error", e);
    return NextResponse.json({ ...base, loggedIn: true, accountName: session.loginName, error: "Não foi possível carregar o status da loja agora." }, { status: 503 });
  }
}
