import { corsJson, corsOptions } from "@/lib/cors";
import { getSessionFromRequest } from "@/lib/auth";
import { marketSellFromSite, parseSellInput } from "@/lib/marketSell";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

/** Anuncia um item da mochila pelo site. Exige a sessão muforja_session. */
export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) return corsJson({ ok: false, message: "Faça login para anunciar um item." }, 401);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return corsJson({ ok: false, message: "JSON inválido." }, 400);
  }
  const parsed = parseSellInput(body ?? {});
  if (!parsed.ok) return corsJson({ ok: false, message: parsed.message }, 400);
  try {
    const result = await marketSellFromSite(session.accountId, parsed.value);
    return corsJson(result.body, result.status);
  } catch (e) {
    console.error("market sell error", e);
    return corsJson({ ok: false, message: "Não foi possível anunciar o item agora." }, 503);
  }
}
