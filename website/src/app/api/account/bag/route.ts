import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { accountCharactersDetailed } from "@/lib/account";

export const dynamic = "force-dynamic";

/** Mochilas dos personagens da conta logada, para anunciar itens pela interface do Mercado. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, message: "Faça login." }, { status: 401 });
  try {
    const chars = await accountCharactersDetailed(session.accountId);
    return NextResponse.json({
      ok: true,
      characters: chars.map((c) => ({
        id: c.id,
        name: c.name,
        className: c.className,
        family: c.family,
        level: c.level,
        inventory: c.inventory,
        equipment: c.equipment,
      })),
    });
  } catch (e) {
    console.error("bag error", e);
    return NextResponse.json({ ok: false, message: "Não foi possível carregar a mochila." }, { status: 503 });
  }
}
