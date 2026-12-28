import { corsJson, corsOptions } from "@/lib/cors";
import { vipFor } from "@/lib/customFeatures";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function GET(req: Request) {
  const character = new URL(req.url).searchParams.get("character")?.trim() ?? "";
  if (!character) {
    return corsJson({ message: "Informe o personagem." }, 400);
  }
  try {
    const data = await vipFor(character);
    if (!data) return corsJson({ message: "Personagem não encontrado." }, 404);
    return corsJson(data);
  } catch (e) {
    console.error("vip error", e);
    return corsJson({ message: "Não foi possível consultar o VIP agora." }, 503);
  }
}
