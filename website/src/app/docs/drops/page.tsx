import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { getDropCatalog } from "@/lib/drops";
import { DropsClient } from "./DropsClient";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Lista de Drops — " + site.name,
  description: "Consulte o que cada monstro dropa e onde ele aparece, ou quais monstros dropam um item no MU FORJA.",
};

export default async function DropsPage() {
  let catalog = null;
  try {
    catalog = await getDropCatalog();
  } catch {
    catalog = null;
  }
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Guia do jogador</span>
          <h1>Lista de Drops</h1>
          <p>Consulte o que cada monstro dropa e onde ele aparece, ou descubra quais monstros dropam um item e onde encontrá-los. <Link href="/docs" className="dl-back">Voltar aos Docs</Link></p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 56 }}>
        {catalog ? <DropsClient catalog={catalog} /> : <p className="panel" style={{ padding: 24 }}>A lista de drops está indisponível no momento. Tente novamente em alguns minutos.</p>}
      </section>
    </>
  );
}
