import { corsJson, corsOptions } from "@/lib/cors";
import { getSessionFromRequest } from "@/lib/auth";
import { jbankMoveFromSite, parseJBankInput } from "@/lib/jbankSite";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptions();
}

/** Deposita ou saca joias/Zen entre a mochila (personagem offline) e o Banco de Joias da conta. */
export async function POST(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) return corsJson({ ok: false, message: "Faça login para movimentar o Banco de Joias." }, 401);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return corsJson({ ok: false, message: "JSON inválido." }, 400);
  }
  const parsed = parseJBankInput(body ?? {});
  if (!parsed.ok) return corsJson({ ok: false, message: parsed.message }, 400);
  try {
    const result = await jbankMoveFromSite(session.accountId, parsed.value);
    return corsJson(result.body, result.status);
  } catch (e) {
    console.error("jbank error", e);
    return corsJson({ ok: false, message: "Não foi possível movimentar o Banco de Joias agora." }, 503);
  }
}
