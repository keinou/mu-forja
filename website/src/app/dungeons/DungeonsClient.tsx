"use client";

import { useEffect, useState } from "react";
import type { DungeonMeta, DungeonRankMode, DungeonRankRow } from "@/lib/dungeons";

export function DungeonsClient({
  dungeon,
  initialRanking,
  initialPartyRanking = [],
}: {
  dungeon: DungeonMeta;
  initialRanking: DungeonRankRow[];
  initialPartyRanking?: DungeonRankRow[];
}) {
  const [tier, setTier] = useState(1);
  const [mode, setMode] = useState<DungeonRankMode>("solo");
  const [soloRanking, setSoloRanking] = useState<DungeonRankRow[]>(initialRanking);
  const [partyRanking, setPartyRanking] = useState<DungeonRankRow[]>(initialPartyRanking);
  const [loading, setLoading] = useState(false);

  const meta = dungeon.tiers[tier - 1] ?? dungeon.tiers[0];
  const ranking = mode === "party" ? partyRanking : soloRanking;
  const rare = meta.rewards.rareChances;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch("/api/dungeons?dungeon=" + encodeURIComponent(dungeon.key) + "&tier=" + tier + "&mode=" + mode, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!alive) return;
        if (Array.isArray(data.soloRanking)) setSoloRanking(data.soloRanking);
        if (Array.isArray(data.partyRanking)) setPartyRanking(data.partyRanking);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [dungeon.key, tier, mode]);
  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {dungeon.tiers.map((t) => {
          const active = t.tier === tier;
          return (
            <button key={t.tier} type="button" onClick={() => setTier(t.tier)} className={active ? "btn btn-accent" : "btn btn-ghost"} style={{ padding: "10px 18px", fontWeight: 700, borderRadius: 10, display: "flex", alignItems: "center", gap: 8 }}>
              <span>Tier {t.tier}</span>
              <span style={{ opacity: active ? 0.95 : 0.72, fontWeight: 500 }}>· {t.name}</span>
            </button>
          );
        })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 16 }}>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Dificuldade Selecionada</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6, color: "#f5c451" }}>Tier {meta.tier} — {meta.name}</div>
          <div style={{ fontSize: 13, opacity: 0.78, marginTop: 6 }}>Recomendado: <strong>{meta.recommended}</strong> · HP das waves: <strong>{meta.waveHpMultiplier}×</strong></div>
        </div>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Boss único: Lorde Gorgon</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{meta.bossName}</div>
          <div style={{ fontSize: 13, opacity: 0.78, marginTop: 4 }}>Boss HP: <strong>{meta.bossHealth.toLocaleString("pt-BR")}</strong> · HP das waves: <strong>{meta.waveHpMultiplier}×</strong></div>
          <div style={{ fontSize: 13, opacity: 0.78, marginTop: 6 }}>{meta.waves} waves ({meta.mobsPerWave} monstros cada) + Boss · Limite {dungeon.timeLimitMinutes} min</div>
        </div>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Loot sorteado por participante</div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6, color: "#f5c451" }}>{meta.rewards.zenRange}</div>
          <div style={{ fontSize: 13, opacity: 0.82, marginTop: 6 }}>{meta.rewards.jewels}</div>
          <div style={{ fontSize: 13, opacity: 0.78, marginTop: 8 }}>Creditado no Banco de Joias ao derrotar o Boss. Cada participante tem o próprio sorteio.</div>
        </div>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Mecânicas ativas no Tier</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            {meta.mechanics.map((m) => (
              <span key={m} style={{ border: "1px solid rgba(245,196,81,0.45)", color: "#f5c451", borderRadius: 999, padding: "5px 10px", fontSize: 12, lineHeight: 1.35 }}>{m}</span>
            ))}
          </div>
        </div>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Chances de drop raro</div>
          <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 14, lineHeight: 1.55 }}>
            <li>Excellent: <strong>{rare.excellent}</strong> · {rare.excellentOptions}</li>
            <li>Loch&apos;s Feather / Crest of Monarch: <strong>{rare.featherOrCrest}</strong></li>
            <li>Jackpot de joias (+3 Bless, +3 Soul, +2 Chaos, +1 Life, +1 Creation): <strong>{rare.jackpot}</strong></li>
          </ul>
        </div>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Limite Diário</div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6, color: "#f5c451" }}>1 entrada/dia (Free) · 3 entradas/dia (VIP)</div>
          <div style={{ fontSize: 13, opacity: 0.78, marginTop: 6 }}>O limite é por conta e reinicia à meia-noite (horário de Brasília).</div>
        </div>
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2, opacity: 0.65 }}>Como Entrar</div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 6 }}>No jogo: tecla D (aba Dungeon)</div>
          <div style={{ fontSize: 13, opacity: 0.78, marginTop: 6 }}>Clique em <strong>Entrar Solo</strong> ou <strong>Entrar Party</strong>, ou use <strong>/dungeon enter &lt;1..5&gt; [party]</strong>.</div>
        </div>
      </div>
      <div className="panel" style={{ padding: 24 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>Tabela de Drops — Tier {meta.tier} ({meta.name})</h2>
        <p style={{ margin: "4px 0 14px", fontSize: 13, opacity: 0.7 }}>Chance de cada item por participante ao derrotar o Lorde Gorgon. Zen e joias vão para o Banco de Joias.</p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid rgba(255,255,255,0.1)", opacity: 0.7 }}>
                <th style={{ padding: "10px 12px" }}>Item</th>
                <th style={{ padding: "10px 12px" }}>Quantidade</th>
                <th style={{ padding: "10px 12px" }}>Chance</th>
              </tr>
            </thead>
            <tbody>
              {meta.dropTable.map((d) => (
                <tr key={d.item} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <td style={{ padding: "10px 12px", fontWeight: 700, color: d.rarity === "epic" ? "#f5c451" : d.rarity === "rare" ? "#e7c27a" : undefined }}>{d.item}</td>
                  <td style={{ padding: "10px 12px" }}>{d.qty}</td>
                  <td style={{ padding: "10px 12px", fontWeight: 800, color: "#f5c451" }}>{d.chancePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: 14, fontSize: 13, opacity: 0.78 }}>
          {meta.waveList.map((w) => <div key={w}>{w}</div>)}
        </div>
      </div>

      <div className="panel" style={{ padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>Top 10 Mais Rápidos — {mode === "party" ? "Party" : "Solo"} — {dungeon.name} (Tier {meta.tier}: {meta.name})</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, opacity: 0.7 }}>Cronometrado em milissegundos do início da Wave 1 até a queda de {meta.bossName}. Solo e Party têm rankings separados.</p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className={mode === "solo" ? "btn btn-accent" : "btn btn-ghost"} onClick={() => setMode("solo")}>Solo ({soloRanking.length})</button>
            <button type="button" className={mode === "party" ? "btn btn-accent" : "btn btn-ghost"} onClick={() => setMode("party")}>Party ({partyRanking.length})</button>
            {loading ? <span style={{ fontSize: 13, opacity: 0.7 }}>Atualizando...</span> : null}
          </div>
        </div>

        {ranking.length === 0 ? (
          <div style={{ padding: "28px 12px", textAlign: "center", opacity: 0.72 }}>
            Nenhuma conclusão {mode === "party" ? "em Party" : "Solo"} registrada no Tier {meta.tier} ainda. Seja o primeiro a conquistar o #1!
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid rgba(255,255,255,0.1)", opacity: 0.7 }}>
                  <th style={{ padding: "10px 12px" }}>Rank</th>
                  <th style={{ padding: "10px 12px" }}>Líder</th>
                  <th style={{ padding: "10px 12px" }}>Grupo</th>
                  <th style={{ padding: "10px 12px" }}>Modo</th>
                  <th style={{ padding: "10px 12px" }}>Tempo</th>
                  <th style={{ padding: "10px 12px" }}>Data</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r) => (
                  <tr key={r.rank + "-" + r.leaderName + "-" + r.completedAt} style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <td style={{ padding: "12px", fontWeight: 800, color: r.rank === 1 ? "#f5c451" : r.rank <= 3 ? "#93c5fd" : undefined }}>#{r.rank}</td>
                    <td style={{ padding: "12px", fontWeight: 700 }}>{r.leaderName}</td>
                    <td style={{ padding: "12px", opacity: 0.85 }}>{r.partyMembers}</td>
                    <td style={{ padding: "12px" }}>{r.partySize > 1 ? "Party (" + r.partySize + ")" : "Solo"}</td>
                    <td style={{ padding: "12px", fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "#f5c451" }}>{r.formattedTime}</td>
                    <td style={{ padding: "12px", opacity: 0.7, fontSize: 12 }}>{new Date(r.completedAt).toLocaleString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}