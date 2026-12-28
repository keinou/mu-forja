"use client";

import { useMemo, useState } from "react";
import { PetEquipButton } from "@/components/PetEquipButton";

export type BestiaryEntry = {
  monster_number: number;
  monster_name: string;
  monster_level: number;
  tier: string;
  kills_required: number;
  bonus_label: string;
  kills: number;
  unlocked: boolean;
  equipped: boolean;
};

export type BestiaryBook = {
  character: string | null;
  unlocked?: number;
  catalogSize: number;
  equipped?: { monster_name: string; monster_number: number } | null;
  bonuses?: { max_hp?: number; phys_dmg?: number; wiz_dmg?: number; defense?: number; money?: number };
  entries: BestiaryEntry[];
};

const tierLabel: Record<string, string> = { normal: "Normal", golden: "Dourado", boss: "Chefe" };

export function AccountBestiary({
  characters,
  books,
  initialCharacter,
  initialTier,
  initialQuery,
}: {
  characters: { name: string; className: string | null }[];
  books: Record<string, BestiaryBook>;
  initialCharacter?: string;
  initialTier?: string;
  initialQuery?: string;
}) {
  const ownInitial = characters.find((c) => c.name.toLowerCase() === (initialCharacter ?? "").toLowerCase())?.name ?? characters[0]?.name ?? "";
  const [selected, setSelected] = useState(ownInitial);
  const [tier, setTier] = useState(initialTier ?? "");
  const [q, setQ] = useState(initialQuery ?? "");

  const book = books[selected] ?? null;
  const entries = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (book?.entries ?? []).filter((e) => {
      if (tier && e.tier !== tier) return false;
      if (query && !e.monster_name.toLowerCase().includes(query) && String(e.monster_number) !== query) return false;
      return true;
    });
  }, [book, tier, q]);

  if (characters.length === 0) {
    return <div className="panel empty">Esta conta ainda não tem personagens. Crie um dentro do jogo.</div>;
  }
  if (!book) {
    return <div className="panel empty">Não foi possível carregar o bestiário agora.</div>;
  }

  const equipped = book.equipped ?? null;

  return (
    <div className="account-bestiary">
      <div className="panel" style={{ padding: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        <label className="field" style={{ minWidth: 220 }}>
          <span>Meu personagem</span>
          <select value={selected} onChange={(e) => setSelected(e.target.value)}>
            {characters.map((c) => (
              <option key={c.name} value={c.name}>{c.name}{c.className ? " · " + c.className : ""}</option>
            ))}
          </select>
        </label>
        <label className="field" style={{ minWidth: 160 }}>
          <span>Tier</span>
          <select value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">Todos</option>
            <option value="normal">Normal</option>
            <option value="golden">Dourado</option>
            <option value="boss">Chefe</option>
          </select>
        </label>
        <label className="field" style={{ minWidth: 180 }}>
          <span>Buscar</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou número" />
        </label>
      </div>

      <div className="grid-3" style={{ marginTop: 24 }}>
        <div className="panel feature">
          <h3>{selected}</h3>
          <p>{book.unlocked ?? 0} de {book.catalogSize} pets desbloqueados.</p>
        </div>
        <div className="panel feature">
          <h3>Pet equipado</h3>
          <p>{equipped ? equipped.monster_name + " (#" + equipped.monster_number + ")" : "Nenhum"}</p>
          {equipped ? (
            <div style={{ marginTop: 10 }}>
              <PetEquipButton character={selected} monsterNumber={equipped.monster_number} equipped />
            </div>
          ) : null}
        </div>
        <div className="panel feature">
          <h3>Bônus permanentes</h3>
          <p>
            +{book.bonuses?.max_hp ?? 0} HP · +{book.bonuses?.phys_dmg ?? 0} dano físico · +{book.bonuses?.wiz_dmg ?? 0} dano mágico · +{book.bonuses?.defense ?? 0} defesa · +{(((book.bonuses?.money ?? 0) * 100)).toFixed(1)}% zen
          </p>
        </div>
      </div>

      <div className="table-wrap" style={{ marginTop: 24 }}>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Monstro</th>
              <th>Nível</th>
              <th>Tier</th>
              <th>Progresso</th>
              <th>Bônus</th>
              <th>Pet</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              const pct = Math.min(100, Math.round((e.kills / Math.max(e.kills_required, 1)) * 100));
              return (
                <tr key={e.monster_number} className={e.equipped ? "row-equipped" : ""}>
                  <td>{e.monster_number}</td>
                  <td className="char-name">{e.monster_name}{e.equipped ? " · equipado" : ""}</td>
                  <td>{e.monster_level}</td>
                  <td><span className={"class-chip tier-" + e.tier}>{tierLabel[e.tier] ?? e.tier}</span></td>
                  <td>
                    <div style={{ minWidth: 140 }}>
                      <div style={{ height: 8, background: "rgba(255,255,255,.08)", borderRadius: 99 }}>
                        <div style={{ width: (e.unlocked ? 100 : pct) + "%", height: 8, borderRadius: 99, background: e.unlocked ? "#d4af37" : "#8b1e3f" }} />
                      </div>
                      <small>{e.unlocked ? "Desbloqueado" : e.kills + "/" + e.kills_required}</small>
                    </div>
                  </td>
                  <td>{e.bonus_label}</td>
                  <td>{e.unlocked ? <PetEquipButton character={selected} monsterNumber={e.monster_number} equipped={e.equipped} /> : <small style={{ color: "var(--dim)" }}>Bloqueado</small>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
