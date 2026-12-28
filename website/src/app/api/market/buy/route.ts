import { corsJson, corsOptions } from "@/lib/cors";
import { marketBuy } from "@/lib/market";
import { getSessionFromRequest } from "@/lib/auth";
import { anyCharacterNameOfAccount, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  let body: { character?: unknown; listingId?: unknown };
  try {
    body = await req.json();
  } catch {
    return corsJson({ ok: false, message: "JSON inválido." }, 400);
  }
  let character = typeof body.character === "string" ? body.character.trim() : "";
  const listingId = Number(body.listingId);
  const session = getSessionFromRequest(req);
  if (!character && session) {
    character = (await anyCharacterNameOfAccount(session.accountId)) ?? "";
    if (!character) return corsJson({ ok: false, message: "Crie um personagem no jogo antes de comprar no mercado." }, 400);
  }
  if (!character) return corsJson({ ok: false, message: "Informe o personagem." }, 400);
  if (!Number.isInteger(listingId) || listingId <= 0) return corsJson({ ok: false, message: "Anúncio inválido." }, 400);
  // Se a compra vem da sessão do site com um personagem informado, ele precisa pertencer à conta logada.
  if (session && typeof body.character === "string" && body.character.trim()) {
    const owned = await ownedCharacter(session.accountId, { name: character });
    if (!owned) return corsJson({ ok: false, message: "Esse personagem não pertence à sua conta." }, 403);
  }
  try {
    const result = await marketBuy(character, listingId);
    return corsJson(result.body, result.status);
  } catch (e) {
    console.error("market marketBuy error", e);
    return corsJson({ ok: false, message: "Não foi possível concluir a operação agora." }, 503);
  }
}
