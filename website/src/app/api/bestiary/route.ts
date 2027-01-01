import { NextResponse } from "next/server";
import { bestiaryFor } from "@/lib/customFeatures";
import { getSessionFromRequest } from "@/lib/auth";
import { anyCharacterNameOfAccount, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ message: "Faça login para consultar o bestiário." }, { status: 401 });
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
    const data = await bestiaryFor(character);
    return NextResponse.json({ ...data, characters: [] });
  } catch (e) {
    console.error("bestiary error", e);
    return NextResponse.json({ message: "Não foi possível consultar o bestiário agora." }, { status: 503 });
  }
}
