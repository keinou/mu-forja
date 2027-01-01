import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { ForgeEmbers } from "@/components/ForgeEmbers";
import {
  COLLECTION_CAPS,
  COLLECTION_CATEGORIES,
  getCollectionCatalog,
  type CollectionCatalog,
} from "@/lib/collection";
import "@/components/collection.css";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Coleção da Forja — " + site.name,
  description:
    "Coleção da Forja do MU FORJA: registre equipamentos de toda a Season 6, desbloqueie bônus permanentes para toda a conta até os tetos de +150 DEF, +300 HP e +80 Dano.",
};

export default async function ColecaoDocsPage() {
  let catalog: CollectionCatalog | null = null;
  try {
    catalog = await getCollectionCatalog();
  } catch {
    catalog = null;
  }

  const totalEntries = catalog?.entries.length ?? 459;
  const normalSets = catalog?.normalSetCount ?? 57;
  const ancientSets = catalog?.ancientSetCount ?? 38;
  const totalCats = COLLECTION_CATEGORIES.length;

  return (
    <>
      <section className="page-hero page-hero-art">
        <ForgeEmbers density="subtle" />
        <div className="container">
          <span className="eyebrow">Guia do jogador</span>
          <h1>Coleção da Forja</h1>
          <p>
            Transforme drops extras em progresso permanente para toda a sua conta. Registre armas, armaduras, escudos, asas, pets e joias da Season 6 — o item é consumido e soma bônus permanentes em todos os seus personagens.{" "}
            <Link href="/docs" className="dl-back">Voltar aos Docs</Link>
          </p>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: 64 }}>
        <div className="col-summary-grid">
          <div className="col-stat-card">
            <small>Catálogo Oficial</small>
            <div className="col-stat-val">{totalEntries} <span>itens em {totalCats} categorias</span></div>
          </div>
          <div className="col-stat-card">
            <small>Sets Catalogados</small>
            <div className="col-stat-val">{normalSets + ancientSets} <span>{normalSets} normais · {ancientSets} Ancient</span></div>
          </div>
          <div className="col-stat-card">
            <small>Teto por Conta</small>
            <div className="col-stat-val">+{COLLECTION_CAPS.def} / +{COLLECTION_CAPS.hp} / +{COLLECTION_CAPS.dmg} <span>DEF / HP / Dano</span></div>
          </div>
          <div className="col-stat-card">
            <small>Balanceamento PvP</small>
            <div className="col-stat-val">50% <span>no combate contra jogadores</span></div>
          </div>
        </div>

        <div className="col-rules-grid">
          <div className="col-rule-card">
            <small>Conta Inteira</small>
            <h3>Progresso compartilhado</h3>
            <p>A Coleção vale para toda a conta. Qualquer personagem da sua conta pode registrar itens e todos recebem imediatamente os bônus acumulados.</p>
          </div>
          <div className="col-rule-card">
            <small>Economia</small>
            <h3>Consome o item</h3>
            <p>Nada é escolhido automaticamente. Arraste o item exato do inventário até a janela da Coleção, ou clique em <strong>Escolher item</strong> e depois no item. A confirmação mostra esse item (modelo, nome, nível, Luck, Skill, Excellent e Ancient) e o tier que será registrado, com o aviso <strong>Este item será CONSUMIDO. Confirmar?</strong>. Se o item vale mais que o tier ganho, tem Luck ou Skill, tem nível acima do necessário ou faz parte de um set que você está usando, uma segunda confirmação é pedida. Itens equipados, em troca ou na loja pessoal não podem ser registrados. O servidor só consome o slot confirmado se o item ainda for o mesmo.</p>
          </div>
          <div className="col-rule-card">
            <small>Upgrade de Tier</small>
            <h3>Sempre para cima</h3>
            <p>Você pode registrar um item Base e evoluí-lo depois com +9, +13, Excellent ou Ancient. O tier Ancient fica acima do Excellent.</p>
          </div>
          <div className="col-rule-card">
            <small>Como Abrir</small>
            <h3>Tecla N ou /colecao</h3>
            <p>No cliente desktop e no Web Client, pressione <kbd className="docs-kbd">N</kbd> para abrir a janela da Coleção. Pelo chat, use <code>/colecao</code>. <code>/colecao reg &lt;slot&gt;</code> apenas mostra a prévia do item daquele slot e não consome nada; o registro só acontece depois da confirmação na janela.</p>
          </div>
        </div>

        <h2 style={{ fontFamily: "var(--font-display)", color: "var(--gold)", marginBottom: 12 }}>Tiers e Multiplicadores</h2>
        <div className="col-table-wrap">
          <table className="col-table">
            <thead>
              <tr>
                <th>Tier</th>
                <th>Requisito do Item</th>
                <th>Multiplicador</th>
                <th>Limite por Tipo</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><span className="col-tier col-tier-0">Base</span></td><td>Qualquer item normal (+0 a +8)</td><td>×1,0</td><td>Joias (anéis e colares) param em Base</td></tr>
              <tr><td><span className="col-tier col-tier-1">+9</span></td><td>Item +9 a +12</td><td>×1,5</td><td>Armaduras, Armas, Escudos, Asas, Pets</td></tr>
              <tr><td><span className="col-tier col-tier-2">+13</span></td><td>Item +13 ou superior</td><td>×2,0</td><td>Pets param em +13</td></tr>
              <tr><td><span className="col-tier col-tier-3">Excellent</span></td><td>Qualquer item Excellent</td><td>×2,5</td><td>Asas param em Excellent</td></tr>
              <tr><td><span className="col-tier col-tier-4">Ancient</span></td><td>Qualquer item Ancient (acima de Excellent)</td><td>×3,0</td><td>Armaduras, Armas e Escudos</td></tr>
            </tbody>
          </table>
        </div>

        <h2 style={{ fontFamily: "var(--font-display)", color: "var(--gold)", marginBottom: 12 }}>Bônus por Peça, Sets e Categorias</h2>
        <div className="col-table-wrap">
          <table className="col-table">
            <thead>
              <tr>
                <th>Fonte</th>
                <th>Bônus Base</th>
                <th>Observação</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Peça de Armadura (Elmo, Peito, Calça, Luva, Bota)</td><td>+0,10 DEF × multiplicador do tier</td><td>Soma fracionária arredondada para baixo no total</td></tr>
              <tr><td>Arma (Espada, Luva RF, Machado, Maça, Lança, Arco, Cajado)</td><td>+0,25 Dano × multiplicador do tier</td><td>Aplica em dano físico, mágico e curse</td></tr>
              <tr><td>Escudo / Joia</td><td>+0,20 DEF × multiplicador do tier</td><td>Joias têm teto no tier Base</td></tr>
              <tr><td>Asas (N1, N2, N3)</td><td>+1,00 DEF × multiplicador do tier</td><td>Teto no tier Excellent</td></tr>
              <tr><td>Pet</td><td>+5 HP × multiplicador do tier</td><td>Teto no tier +13</td></tr>
              <tr><td>Set Normal completo ({normalSets} sets)</td><td>+1 DEF e +2 HP</td><td>Todas as peças registradas em qualquer tier</td></tr>
              <tr><td>Set Ancient completo ({ancientSets} sets, inclui sets de 2 peças)</td><td>+2 DEF e +4 HP</td><td>Todas as peças registradas no tier Ancient</td></tr>
              <tr><td>Categoria 100% completa ({totalCats} categorias)</td><td>+2 DEF, +4 HP e +0,25 Dano</td><td>Todas as entradas da categoria registradas</td></tr>
            </tbody>
          </table>
        </div>

        {catalog && (
          <>
            <h2 style={{ fontFamily: "var(--font-display)", color: "var(--gold)", marginBottom: 12 }}>Categorias do Catálogo ({totalEntries} itens)</h2>
            <div className="col-table-wrap">
              <table className="col-table">
                <thead>
                  <tr>
                    <th>Categoria</th>
                    <th>Itens no Catálogo</th>
                  </tr>
                </thead>
                <tbody>
                  {COLLECTION_CATEGORIES.map((c) => (
                    <tr key={c.id}>
                      <td>{c.label}</td>
                      <td>{catalog?.categoryCounts[c.id] ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="col-rule-card" style={{ marginBottom: 24 }}>
          <small>Exclusões</small>
          <h3>Itens que não entram na Coleção</h3>
          <p>
            Ficam de fora do catálogo: 53 Lucky Items, munições (Bolt/Arrows), 6 Small Wings, 5 pets exclusivos de Cash Shop, itens de quest, itens vinculados à conta e itens com tempo de expiração.
          </p>
        </div>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link href="/account?tab=colecao" className="btn btn-gold">Ver Minha Coleção</Link>
          <Link href="/docs" className="btn btn-ghost">Voltar à Documentação</Link>
        </div>
      </section>
    </>
  );
}
