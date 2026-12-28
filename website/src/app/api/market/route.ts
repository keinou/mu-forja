import { corsJson, corsOptions } from "@/lib/cors";
import { marketOverview } from "@/lib/market";
import { getSessionFromRequest } from "@/lib/auth";
import { anyCharacterNameOfAccount } from "@/lib/account";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const currency = url.searchParams.get("currency")?.trim().toLowerCase() ?? "";
  const flag = (name: string) => ["1", "true", "yes"].includes((url.searchParams.get(name) ?? "").toLowerCase());
  const excellent = flag("excellent");
  const luck = flag("luck");
  const skill = flag("skill");
  const ancient = flag("ancient");
  const category = url.searchParams.get("category")?.trim().toLowerCase() ?? "all";
  const characterParam = url.searchParams.get("character")?.trim() ?? "";
  let character = characterParam;
  const session = getSessionFromRequest(req);
  let sessionAccount = false;
  try {
    // Sem personagem informado, mas com sessão do site: usa a conta logada.
    if (!character && session) {
      const name = await anyCharacterNameOfAccount(session.accountId);
      if (name) {
        character = name;
        sessionAccount = true;
      } else {
        const data = (await marketOverview({ q, currency, excellent, category, luck, skill, ancient })) as Record<string, unknown>;
        const { jewelBankForAccountOnly } = await import("@/lib/market");
        Object.assign(data, await jewelBankForAccountOnly(session.accountId));
        data.loggedIn = true;
        data.loginName = session.loginName;
        return corsJson(data);
      }
    }
    const data = (await marketOverview({
      q,
      currency,
      excellent,
      category,
      luck,
      skill,
      ancient,
      character: character || undefined,
      includeBag: Boolean(characterParam),
    })) as Record<string, unknown>;
    if (session) {
      data.loggedIn = true;
      data.loginName = session.loginName;
    }
    if (sessionAccount) data.viaSession = true;
    return corsJson(data);
  } catch (e) {
    console.error("market error", e);
    return corsJson({ message: "Não foi possível carregar o mercado agora." }, 503);
  }
}
