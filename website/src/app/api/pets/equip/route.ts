import { corsJson, corsOptions } from "@/lib/cors";
import { equipPet } from "@/lib/customFeatures";
import { getSessionFromRequest } from "@/lib/auth";
import { ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return corsJson({ message: "Faça login para equipar pets." }, 401);
  }

  let body: { character?: unknown; monsterNumber?: unknown };
  try {
    body = await req.json();
  } catch {
    return corsJson({ message: "JSON inválido." }, 400);
  }
  const character = typeof body.character === "string" ? body.character.trim() : "";
  if (!character) return corsJson({ message: "Informe o personagem." }, 400);

  let monsterNumber: number | null = null;
  if (body.monsterNumber !== null && body.monsterNumber !== undefined) {
    const n = Number(body.monsterNumber);
    if (!Number.isInteger(n)) return corsJson({ message: "Número de monstro inválido." }, 400);
    monsterNumber = n;
  }

  const owned = await ownedCharacter(session.accountId, { name: character }).catch(() => null);
  if (!owned) {
    return corsJson({ message: "Esse personagem não pertence à sua conta." }, 403);
  }

  try {
    const result = await equipPet(character, monsterNumber);
    return corsJson(result.body, result.status);
  } catch (e) {
    console.error("equipPet error", e);
    return corsJson({ message: "Não foi possível alterar o pet agora." }, 503);
  }
}
