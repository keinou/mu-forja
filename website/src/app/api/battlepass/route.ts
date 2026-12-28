import { corsJson, corsOptions } from "@/lib/cors";
import { battlePassFor } from "@/lib/customFeatures";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function GET(req: Request) {
  const character = new URL(req.url).searchParams.get("character")?.trim() || null;
  try {
    const data = await battlePassFor(character);
    return corsJson({ ...data, characters: [] });
  } catch (e) {
    console.error("battlepass error", e);
    return corsJson({ message: "Não foi possível consultar o passe agora." }, 503);
  }
}
