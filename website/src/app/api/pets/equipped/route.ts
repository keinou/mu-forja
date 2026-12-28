import { corsJson, corsOptions } from "@/lib/cors";
import { allEquippedPets, equippedPet } from "@/lib/customFeatures";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const all = params.get("all");
  const character = params.get("character")?.trim() ?? "";

  try {
    if (all === "1" || all === "true") {
      const res = corsJson(await allEquippedPets());
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
    if (!character) {
      const res = corsJson({ character: null, monster_number: null, monster_name: null, tier: null });
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
    const res = corsJson(await equippedPet(character));
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    console.error("equipped pet error", e);
    return corsJson({ character: character || null, monster_number: null, monster_name: null, tier: null, error: "unavailable" }, 503);
  }
}