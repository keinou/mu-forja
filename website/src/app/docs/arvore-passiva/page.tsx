import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { getPassiveTreeCatalog, type TreeCatalog } from "@/lib/passiveTree";
import { PassiveTreeViewer } from "@/components/PassiveTreeViewer";
import "@/components/passive-tree.css";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Árvore Passiva da Forja — " + site.name,
  description: "Árvore Passiva da Forja: 308 nós compartilhados entre as classes, até 127 pontos, keystones, notáveis, respec e regras de PvP.",
};

export default async function PassiveTreeDocsPage() {
  let catalog: TreeCatalog | null = null;
  try {
    catalog = await getPassiveTreeCatalog();
  } catch {
    catalog = null;
  }
  const keystones = catalog?.nodes.filter((n) => n.kind === "keystone") ?? [];
  const notables = catalog?.nodes.filter((n) => n.kind === "notable") ?? [];
  const counts = catalog
    ? {
        total: catalog.nodes.length,
        small: catalog.nodes.filter((n) => n.kind === "small").length,
        notable: notables.length,
        keystone: keystones.length,
        socket: catalog.nodes.filter((n) => n.kind === "socket").length,
        start: catalog.nodes.filter((n) => n.kind === "start").length,
      }
    : null;

  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Guia do jogador</span>
          <h1>Árvore Passiva da Forja</h1>
          <p>
            Uma árvore de talentos compartilhada por todas as classes, no estilo Path of Exile. Cada personagem começa no início da sua classe e liga nós vizinhos para ganhar bônus permanentes.{" "}
            <Link href="/docs" className="dl-back">Voltar aos Docs</Link>
          </p>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: 56 }}>
        <div className="ptree-rules">
          <div className="ptree-card">
            <small>Pontos · até 127</small>
            <h3>Como ganhar pontos</h3>
            <p>1 ponto por Reset (até 100) + 1 ponto a cada 10 Master Levels (até 20, Master Level 200) + 1 ponto a cada 50 pets desbloqueados no Bestiário (até 7). Personagens existentes recebem os pontos retroativamente.</p>
          </div>
          <div className="ptree-card">
            <small>Respec</small>
            <h3>Custos para desfazer</h3>
            <p>Remover um nó custa 500.000 × Resets (mínimo 1) de Zen. O respec completo custa 1 Jewel of Creation + 2.000.000 × Resets (mínimo 1) de Zen, só em zona segura, fora de Dungeon e eventos, com 10 s de espera e no máximo 3 por dia. O primeiro respec completo de cada personagem é grátis no lançamento.</p>
          </div>
          <div className="ptree-card">
            <small>PvP</small>
            <h3>Bônus pela metade</h3>
            <p>Contra jogadores, os bônus ofensivos, de chance, de reflexão e de redução de dano da árvore valem 50%, respeitando os limites de PvP.</p>
          </div>
          <div className="ptree-card">
            <small>Como abrir</small>
            <h3>Tecla [ ou janela Master</h3>
            <p>Abra a árvore com a tecla <kbd className="docs-kbd">[</kbd> ou pelo botão “Árvore da Forja” na janela Master (A). Sem a janela, use <code>/arvore</code>, <code>/arvore alocar &lt;id&gt;</code>, <code>/arvore remover &lt;id&gt;</code> e <code>/arvore respec</code>.</p>
          </div>
        </div>

        {catalog && counts ? (
          <>
            <p className="docs-p">
              {counts.total} nós: {counts.start} inícios de classe, {counts.small} menores, {counts.notable} notáveis, {counts.keystone} keystones e {counts.socket} engastes de joia (os engastes dão +5 em todos os atributos base; as joias chegam numa fase futura). As alocações precisam estar ligadas ao início da sua classe.
            </p>
            <PassiveTreeViewer catalog={catalog} />

            <div className="ptree-section">
              <h2>Keystones ({keystones.length})</h2>
              <p className="docs-p">Keystones mudam regras do personagem: dão um ganho forte em troca de uma desvantagem.</p>
              <div className="ptree-cards">
                {keystones.map((n) => (
                  <div className="ptree-card" key={n.id}>
                    <small>Keystone · #{n.id}{n.enabled ? "" : " · em breve"}</small>
                    <h3>{n.name}</h3>
                    <p>{n.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="ptree-section">
              <h2>Notáveis ({notables.length})</h2>
              <div className="docs-table-wrap">
                <table className="docs-table">
                  <thead><tr><th>#</th><th>Nome</th><th>Região</th><th>Bônus</th></tr></thead>
                  <tbody>
                    {notables.map((n) => (
                      <tr key={n.id}><td>{n.id}</td><td>{n.name}</td><td>{n.region}</td><td>{n.description}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <p className="panel" style={{ padding: 24 }}>A árvore está indisponível no momento. Tente novamente em alguns minutos.</p>
        )}

        <p className="docs-p" style={{ marginTop: 24 }}>
          Para ver a árvore dos seus próprios personagens, entre em <Link href="/account?tab=arvore">Minha Conta → Árvore Passiva</Link>.
        </p>
      </section>
    </>
  );
}
