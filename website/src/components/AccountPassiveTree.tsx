"use client";

import { useState } from "react";
import type { CharacterTree, TreeCatalog } from "@/lib/passiveTree";
import { PassiveTreeViewer } from "./PassiveTreeViewer";
import "./passive-tree.css";

export function AccountPassiveTree({ catalog, trees }: { catalog: TreeCatalog | null; trees: CharacterTree[] }) {
  const [idx, setIdx] = useState(0);
  if (!catalog) return <div className="panel empty">A Árvore Passiva está indisponível no momento.</div>;
  if (trees.length === 0) return <div className="panel empty">Esta conta ainda não tem personagens.</div>;
  const t = trees[Math.min(idx, trees.length - 1)];
  const allocated = [...t.allocated];
  return (
    <div className="account-passive-tree">
      <div className="ptree-char-tabs" role="tablist" aria-label="Personagens da conta">
        {trees.map((c, i) => (
          <button key={c.id} type="button" role="tab" aria-selected={i === idx} className={"ptree-pill" + (i === idx ? " active" : "")} onClick={() => setIdx(i)}>
            {c.name}{c.className ? " · " + c.className : ""}
          </button>
        ))}
      </div>
      <div className="ptree-stats">
        <div className="ptree-stat"><small>Pontos ganhos</small><b>{t.earned}</b></div>
        <div className="ptree-stat"><small>Gastos</small><b>{t.spent}</b></div>
        <div className="ptree-stat"><small>Disponíveis</small><b>{Math.max(0, t.earned - t.spent)}</b></div>
        <div className="ptree-stat"><small>Resets</small><b>{t.fromResets}/100</b></div>
        <div className="ptree-stat"><small>Master</small><b>{t.fromMaster}/20</b></div>
        <div className="ptree-stat"><small>Bestiário</small><b>{t.fromBestiary}/7</b></div>
      </div>
      <PassiveTreeViewer catalog={catalog} allocated={allocated} highlightLabel={"Árvore de " + t.name} />
      <p className="docs-p" style={{ marginTop: 10, color: "var(--muted)" }}>
        Somente leitura. Para alocar, remover ou fazer respec, use a janela da árvore no jogo (tecla [ ou botão na janela Master).
        {t.launchRefundUsed ? "" : " O respec completo grátis de lançamento ainda está disponível para este personagem."}
      </p>
    </div>
  );
}
