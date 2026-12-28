import type { Metadata } from "next";
import { site } from "@/config/site";
import Link from "next/link";
import { battlePassFor } from "@/lib/customFeatures";
import { getSession } from "@/lib/auth";
import { charactersOfAccount } from "@/lib/account";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Passe da Forja — ${site.name}` };

export default async function BattlePassPage({ searchParams }: { searchParams: Promise<{ character?: string }> }) {
  const params = await searchParams;
  const session = await getSession();
  let mine: { name: string; className: string }[] = [];
  if (session) {
    try {
      mine = await charactersOfAccount(session.accountId);
    } catch {
      mine = [];
    }
  }
  let selected = "";
  if (session && mine.length) {
    const requested = params.character?.trim() || "";
    const own = mine.find((c) => c.name.toLowerCase() === requested.toLowerCase());
    selected = own ? own.name : mine[0].name;
  }
  let data: Awaited<ReturnType<typeof battlePassFor>> | null = null;
  let error = false;
  try {
    data = await battlePassFor(session ? (selected || null) : null);
  } catch {
    error = true;
  }

  const free = data?.rewards.filter((r) => r.track === "free") ?? [];
  const premium = data?.rewards.filter((r) => r.track === "premium") ?? [];
  const progress = data?.progress ?? null;

  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Temporada 1</span>
          <h1>Passe da Forja</h1>
          <p>Duas trilhas. A gratuita entrega progresso jogável. A premium é cosmética e de conveniência, sem poder de combate.</p>
        </div>
      </section>
      <section className="container section">
        {session ? (
          <div className="session-banner"><span>Conectado como <b>{session.loginName}</b>. Mostrando o passe dos seus personagens{selected ? <> — agora: <b>{selected}</b></> : null}.</span><Link href="/account">Minha Conta →</Link></div>
        ) : (
          <div className="session-banner muted"><span><Link href="/login?next=/battlepass">Entre na sua conta</Link> para ver automaticamente o progresso do Passe dos seus personagens.</span></div>
        )}
        {error || !data ? (
          <div className="panel empty">Não foi possível carregar o passe agora.</div>
        ) : (
          <>
            {session ? (
            <form className="panel" method="get" style={{ padding: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
              <label className="field" style={{ minWidth: 240 }}>
                <span>Meu personagem</span>
                <select name="character" defaultValue={selected}>
                  {mine.length === 0 ? <option value="">Nenhum personagem</option> : null}
                  {mine.map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </label>
              <button className="btn btn-gold" type="submit">Ver progresso</button>
            </form>
            ) : (
            <div className="panel" style={{ padding: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
              <p style={{ margin: 0, color: "var(--muted)" }}>Entre na sua conta para ver o progresso do Passe dos seus personagens.</p>
              <Link href="/login?next=/battlepass" className="btn btn-gold">Entrar para ver seu progresso</Link>
            </div>
            )}

            <div className="grid-3" style={{ marginTop: 24 }}>
              <div className="panel feature">
                <h3>Nível</h3>
                <p>{progress ? `${progress.level} / ${data.maxLevel}` : "Selecione um personagem"}</p>
              </div>
              <div className="panel feature">
                <h3>XP</h3>
                <p>{progress ? `${progress.xp} XP · ${data.xpPerLevel} XP por nível` : "—"}</p>
              </div>
              <div className="panel feature">
                <h3>Trilha</h3>
                <p>{progress ? (progress.is_premium ? "Premium ativa" : "Gratuita") : "—"}</p>
              </div>
            </div>

            <div className="section-head" style={{ marginTop: 36 }}>
              <span className="eyebrow">Missões</span>
              <h2 className="section-title">Progresso automático</h2>
            </div>
            <div className="grid-3">
              {data.missions.map((m) => {
                const value = progress ? Number((progress as Record<string, unknown>)[m.field] ?? 0) : 0;
                const pct = m.goal ? Math.min(100, Math.round((value / m.goal) * 100)) : 0;
                return (
                  <div className="panel feature" key={m.id}>
                    <h3>{m.label}</h3>
                    <p>{progress ? (m.goal ? `${value} / ${m.goal}` : String(value)) : "—"}</p>
                    {m.goal ? (
                      <div style={{ height: 8, background: "rgba(255,255,255,.08)", borderRadius: 99 }}>
                        <div style={{ width: `${pct}%`, height: 8, borderRadius: 99, background: "#d4af37" }} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="panel" style={{ marginTop: 24, padding: 18 }}>
              <p style={{ margin: 0, color: "var(--muted)" }}>
                No jogo: <strong>/pass</strong> mostra nível, XP e missões. <strong>/pass claim</strong> resgata as recompensas disponíveis.
                O Zen da trilha gratuita é entregue no inventário. Joias, materiais e orbes aparecem no registro da recompensa.
              </p>
            </div>

            <div className="split" style={{ marginTop: 28, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
              <div className="table-wrap">
                <h3 className="panel-title" style={{ padding: "12px 16px" }}>Trilha Gratuita</h3>
                <table>
                  <thead><tr><th>Nível</th><th>Recompensa</th></tr></thead>
                  <tbody>
                    {free.map((r) => (
                      <tr key={r.level}>
                        <td>{r.level}{progress && progress.claimed_free_level >= r.level ? " ✓" : ""}</td>
                        <td>{r.reward_label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-wrap">
                <h3 className="panel-title" style={{ padding: "12px 16px" }}>Trilha Premium · Cosmética / QoL</h3>
                <table>
                  <thead><tr><th>Nível</th><th>Recompensa</th></tr></thead>
                  <tbody>
                    {premium.map((r) => (
                      <tr key={r.level}>
                        <td>{r.level}{progress && progress.claimed_premium_level >= r.level ? " ✓" : ""}</td>
                        <td>{r.reward_label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
