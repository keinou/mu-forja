import { corsJson, corsOptions } from "@/lib/cors";
import { marketCancel } from "@/lib/market";
import { getSessionFromRequest } from "@/lib/auth";
import { anyCharacterNameOfAccount, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return corsJson({ ok: false, message: "Faça login para cancelar um anúncio." }, 401);
  }

  let body: { character?: unknown; listingId?: unknown };
  try {
    body = await req.json();
  } catch {
    return corsJson({ ok: false, message: "JSON inválido." }, 400);
  }
  let character = typeof body.character === "string" ? body.character.trim() : "";
  const listingId = Number(body.listingId);
  if (!character) {
    character = (await anyCharacterNameOfAccount(session.accountId)) ?? "";
    if (!character) return corsJson({ ok: false, message: "Nenhum personagem nesta conta." }, 400);
  }
  if (!Number.isInteger(listingId) || listingId <= 0) {
    return corsJson({ ok: false, message: "Anúncio inválido." }, 400);
  }

  const owned = await ownedCharacter(session.accountId, { name: character });
  if (!owned) {
    return corsJson({ ok: false, message: "Esse personagem não pertence à sua conta." }, 403);
  }

  try {
    const result = await marketCancel(character, listingId);
    return corsJson(result.body, result.status);
  } catch (e) {
    console.error("market cancel error", e);
    return corsJson({ ok: false, message: "Não foi possível cancelar o anúncio agora." }, 503);
  }
}
