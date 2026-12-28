"use client";

import { useMemo, useState } from "react";
import { classFamilies } from "@/lib/classes";
import type { RankedCharacter, RankedGuild } from "@/lib/rankings";
import { CharacterTable, GuildTable } from "@/components/RankingTables";
import { Corners } from "@/components/Corners";

export function RankingsClient({ characters, guilds }: { characters: RankedCharacter[]; guilds: RankedGuild[] }) {
  const [view, setView] = useState<"chars" | "guilds">("chars");
  const [family, setFamily] = useState<string>("all");

  const filtered = useMemo(() => {
    const list = family === "all" ? characters : characters.filter((c) => c.family === family);
    return list.map((c, i) => ({ ...c, rank: i + 1 }));
  }, [characters, family]);

  return (
    <>
      <div className="tabs">
        <button className={`tab ${view === "chars" ? "active" : ""}`} onClick={() => setView("chars")}>Personagens</button>
        <button className={`tab ${view === "guilds" ? "active" : ""}`} onClick={() => setView("guilds")}>Guilds</button>
      </div>
      {view === "chars" && (
        <>
          <div className="tabs">
            {classFamilies.map((f) => (
              <button key={f.id} className={`tab ${family === f.id ? "active" : ""}`} onClick={() => setFamily(f.id)}>{f.label}</button>
            ))}
          </div>
          <div className="panel panel-ornate">
            <Corners />
            <div className="panel-title"><h3>Top Personagens</h3><span style={{ color: "var(--muted)", fontSize: 13 }}>{filtered.length} no ranking</span></div>
            <CharacterTable rows={filtered} />
          </div>
        </>
      )}
      {view === "guilds" && (
        <div className="panel panel-ornate">
          <Corners />
          <div className="panel-title"><h3>Top Guilds</h3></div>
          <GuildTable rows={guilds} />
        </div>
      )}
    </>
  );
}
