"use client";

import { useMemo, useState } from "react";
import { DOC_SECTIONS, type DocBlock } from "@/data/docs";

function Block({ block }: { block: DocBlock }) {
  if (block.type === "p") return <p className="docs-p">{block.text}</p>;
  if (block.type === "h") return <h3 className="docs-h">{block.text}</h3>;
  if (block.type === "ul") {
    return (
      <ul className="docs-ul">
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.type === "callout") {
    return (
      <div className="docs-callout">
        <strong>{block.title}</strong>
        <p>{block.text}</p>
      </div>
    );
  }
  if (block.type === "keys") {
    return (
      <div className="docs-keys">
        {block.items.map((item) => (
          <span key={item.key} className="docs-key-item">
            <kbd className="docs-kbd">{item.key}</kbd>
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="docs-table-wrap">
      <table className="docs-table">
        <thead>
          <tr>
            {block.headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, idx) => (
            <tr key={idx}>
              {row.map((cell, cidx) => (
                <td key={cidx}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function topicText(topic: (typeof DOC_SECTIONS)[number]["topics"][number]): string {
  const parts = [topic.title, ...topic.keywords];
  for (const block of topic.blocks) {
    if (block.type === "p" || block.type === "h") parts.push(block.text);
    if (block.type === "ul") parts.push(...block.items);
    if (block.type === "callout") parts.push(block.title, block.text);
    if (block.type === "keys") parts.push(...block.items.map((i) => i.key + " " + i.label));
    if (block.type === "table") parts.push(...block.headers, ...block.rows.flat());
  }
  return parts.join(" ").toLowerCase();
}

export function DocsClient() {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(DOC_SECTIONS[0].topics[0].id);
  const [navOpen, setNavOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_SECTIONS;
    return DOC_SECTIONS.map((section) => ({
      ...section,
      topics: section.topics.filter((topic) => topicText(topic).includes(q)),
    })).filter((section) => section.topics.length > 0);
  }, [query]);

  const visibleTopics = filtered.flatMap((s) => s.topics);

  return (
    <div className="docs-layout">
      <aside className={"docs-side panel" + (navOpen ? " open" : "")}>
        <button type="button" className="btn btn-ghost docs-side-toggle" onClick={() => setNavOpen((v) => !v)}>
          {navOpen ? "Fechar índice" : "Abrir índice"}
        </button>
        <label className="docs-search">
          <span>Buscar</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tópico ou comando" aria-label="Buscar na documentação" />
        </label>
        <nav aria-label="Seções da documentação">
          {filtered.map((section) => (
            <div key={section.id} className="docs-nav-group">
              <div className="docs-nav-title">{section.title}</div>
              {section.topics.map((topic) => (
                <a key={topic.id} href={"#" + topic.id} className={active === topic.id ? "active" : ""} onClick={() => { setActive(topic.id); setNavOpen(false); }}>
                  {topic.title}
                </a>
              ))}
            </div>
          ))}
          {filtered.length === 0 ? <p className="docs-empty">Nenhum tópico encontrado.</p> : null}
          <div className="docs-nav-group">
            <div className="docs-nav-title">Referências</div>
            <a href="/docs/drops">Lista de Drops</a>
            <a href="/docs/arvore-passiva">Árvore Passiva da Forja</a>
            <a href="/docs/colecao">Coleção da Forja</a>
          </div>
        </nav>
      </aside>
      <div className="docs-main">
        {visibleTopics.map((topic) => (
          <article key={topic.id} id={topic.id} className="panel docs-article">
            <h2>{topic.title}</h2>
            {topic.blocks.map((block, idx) => (
              <Block key={idx} block={block} />
            ))}
          </article>
        ))}
      </div>
    </div>
  );
}