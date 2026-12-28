import { familyGlyph } from "@/lib/classes";
import type { RankedCharacter, RankedGuild } from "@/lib/rankings";

export function CharacterTable({ rows }: { rows: RankedCharacter[] }) {
  if (!rows.length) return <div className="empty">Nenhum personagem encontrado para este filtro.</div>;
  return (
    <div className="table-wrap">
      <table className="rank">
        <thead>
          <tr>
            <th>#</th>
            <th>Personagem</th>
            <th>Classe</th>
            <th className="num">Level</th>
            <th className="num">Master</th>
            <th className="num">Resets</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.name}>
              <td><span className={`rank-pos ${c.rank <= 3 ? "p" + c.rank : ""}`}>{c.rank}</span></td>
              <td className="char-name">{c.name}</td>
              <td><span className="class-chip"><span className="g">{familyGlyph[c.family] ?? "◆"}</span>{c.className}</span></td>
              <td className="num">{c.level}</td>
              <td className="num">{c.masterLevel}</td>
              <td className="num">{c.resets}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GuildTable({ rows }: { rows: RankedGuild[] }) {
  if (!rows.length) return <div className="empty">Nenhuma guild formada ainda. Seja o primeiro a fundar a sua!</div>;
  return (
    <div className="table-wrap">
      <table className="rank">
        <thead>
          <tr>
            <th>#</th>
            <th>Guild</th>
            <th>Mestre</th>
            <th className="num">Membros</th>
            <th className="num">Pontos</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.name}>
              <td><span className={`rank-pos ${g.rank <= 3 ? "p" + g.rank : ""}`}>{g.rank}</span></td>
              <td className="char-name">{g.name}</td>
              <td>{g.master ?? "—"}</td>
              <td className="num">{g.members}</td>
              <td className="num">{g.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
