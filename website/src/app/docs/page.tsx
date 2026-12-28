import type { Metadata } from "next";
import { site } from "@/config/site";
import { DocsClient } from "./DocsClient";

export const metadata: Metadata = {
  title: "Docs — " + site.name,
  description: "Guia do jogador do MU FORJA: rates, comandos, Bestiário, Dungeon, Mercado, Passe, VIP e Launcher.",
};

export default function DocsPage() {
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Guia do jogador</span>
          <h1>Docs</h1>
          <p>Como funcionam os sistemas do MU FORJA: rates, atalhos, Bestiário, Dungeon, Mercado, Banco de Joias, Passe, VIP, spots e Launcher.</p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 56 }}>
        <DocsClient />
      </section>
    </>
  );
}