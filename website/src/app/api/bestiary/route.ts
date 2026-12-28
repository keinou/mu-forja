import { corsJson, corsOptions } from "@/lib/cors";
import { bestiaryFor } from "@/lib/customFeatures";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function GET(req: Request) {
  const character = new URL(req.url).searchParams.get("character")?.trim() || null;
  try {
    const data = await bestiaryFor(character);
    return corsJson({ ...data, characters: [] });
  } catch (e) {
    console.error("bestiary error", e);
    return corsJson({ message: "Não foi possível consultar o bestiário agora." }, 503);
  }
}
