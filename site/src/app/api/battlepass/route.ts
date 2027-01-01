import { NextResponse } from "next/server";
import { battlePassFor } from "@/lib/customFeatures";
import { getSessionFromRequest } from "@/lib/auth";
import { anyCharacterNameOfAccount, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ message: "Faça login para consultar o passe de batalha." }, { status: 401 });
  }

  let character = new URL(req.url).searchParams.get("character")?.trim() || null;
  if (character) {
    const owned = await ownedCharacter(session.accountId, { name: character }).catch(() => null);
    if (!owned) {
      return NextResponse.json({ message: "Esse personagem não pertence à sua conta." }, { status: 403 });
    }
  } else {
    character = await anyCharacterNameOfAccount(session.accountId);
  }

  try {
    const data = await battlePassFor(character);
    return NextResponse.json({ ...data, characters: [] });
  } catch (e) {
    console.error("battlepass error", e);
    return NextResponse.json({ message: "Não foi possível consultar o passe agora." }, { status: 503 });
  }
}
