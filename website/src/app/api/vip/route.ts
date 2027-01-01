import { NextResponse } from "next/server";
import { vipFor } from "@/lib/customFeatures";
import { getSessionFromRequest } from "@/lib/auth";
import { anyCharacterNameOfAccount, ownedCharacter } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ message: "Faça login para consultar o status VIP." }, { status: 401 });
  }

  let character = new URL(req.url).searchParams.get("character")?.trim() ?? "";
  if (character) {
    const owned = await ownedCharacter(session.accountId, { name: character }).catch(() => null);
    if (!owned) {
      return NextResponse.json({ message: "Esse personagem não pertence à sua conta." }, { status: 403 });
    }
  } else {
    character = (await anyCharacterNameOfAccount(session.accountId)) ?? "";
    if (!character) {
      return NextResponse.json({ message: "Nenhum personagem encontrado nesta conta." }, { status: 404 });
    }
  }

  try {
    const data = await vipFor(character);
    if (!data) return NextResponse.json({ message: "Personagem não encontrado." }, { status: 404 });
    return NextResponse.json(data);
  } catch (e) {
    console.error("vip error", e);
    return NextResponse.json({ message: "Não foi possível consultar o VIP agora." }, { status: 503 });
  }
}
