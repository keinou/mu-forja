import type { Metadata } from "next";
import { ForgeEmbers } from "@/components/ForgeEmbers";
import Link from "next/link";
import { Suspense } from "react";
import { site } from "@/config/site";
import { getSession } from "@/lib/auth";
import { accountSummary, accountCharactersDetailed, deliveriesOfAccount } from "@/lib/account";
import { marketOverview } from "@/lib/market";
import { anyCharacterNameOfAccount } from "@/lib/account";
import { Corners } from "@/components/Corners";
import { Emblem } from "@/components/Emblem";
import { AccountClient, type AccountCharacterView } from "./AccountClient";
import { bestiaryFor } from "@/lib/customFeatures";
import type { BestiaryBook } from "@/components/AccountBestiary";
import { getPassiveTreeCatalog, getAccountPassiveTrees, type CharacterTree, type TreeCatalog } from "@/lib/passiveTree";
import { getCollectionCatalog, getAccountCollection, type CollectionCatalog, type AccountCollectionSummary } from "@/lib/collection";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Minha Conta — ${site.name}` };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ tab?: string; character?: string; tier?: string; q?: string }> }) {
  const params = await searchParams;
  const session = await getSession();
  const summary = session ? await accountSummary(session.accountId) : null;

  if (!session || !summary) {
    return (
      <>
        <section className="page-hero page-hero-art">
        <ForgeEmbers density="subtle" />
          <div className="container">
            <span className="eyebrow">Área do jogador</span>
            <h1>Minha Conta</h1>
            <p>Entre com sua conta do jogo para ver seus personagens, itens equipados, Banco de Joias e mercado.</p>
          </div>
        </section>
        <section className="container" style={{ paddingBottom: 40 }}>
          <div className="panel panel-ornate account-locked">
            <Corners />
            <div className="feature-icon" style={{ margin: "0 auto 14px" }}><Emblem className="brand-emblem" /></div>
            <h2 className="gold-text" style={{ fontFamily: "var(--font-display)" }}>Você precisa estar conectado</h2>
            <p style={{ color: "var(--muted)" }}>Faça login para acessar o painel da sua conta.</p>
            <div className="hero-cta">
              <Link href="/login?next=/account" className="btn btn-gold">Entrar</Link>
              <Link href="/register" className="btn btn-ghost">Criar Conta Grátis</Link>
            </div>
          </div>
        </section>
      </>
    );
  }

  const [characters, deliveries] = await Promise.all([
    accountCharactersDetailed(session.accountId),
    deliveriesOfAccount(session.accountId),
  ]);
  let ownListings: { id: number; itemName: string; itemLevel: number; price: number; currency: string; excellentCount: number; isAncient: boolean; seller: string }[] = [];
  try {
    const anyChar = await anyCharacterNameOfAccount(session.accountId);
    if (anyChar) {
      const ov = (await marketOverview({ character: anyChar })) as { ownListings?: typeof ownListings };
      ownListings = ov.ownListings ?? [];
    }
  } catch {
    ownListings = [];
  }

  const bestiaryBooks: Record<string, BestiaryBook> = {};
  if (params.tab === "bestiary") {
    await Promise.all(characters.map(async (c) => {
      try {
        const book = await bestiaryFor(c.name);
        bestiaryBooks[c.name] = {
          character: book.character,
          unlocked: book.unlocked,
          catalogSize: book.catalogSize,
          equipped: book.equipped,
          bonuses: book.bonuses,
          entries: book.entries,
        };
      } catch {
        /* leave missing */
      }
    }));
  }

  let passiveCatalog: TreeCatalog | null = null;
  let passiveTrees: CharacterTree[] = [];
  if (params.tab === "arvore") {
    try {
      [passiveCatalog, passiveTrees] = await Promise.all([getPassiveTreeCatalog(), getAccountPassiveTrees(session.accountId)]);
    } catch {
      passiveCatalog = null;
      passiveTrees = [];
    }
  }
  let collectionCatalog: CollectionCatalog | null = null;
  let collectionSummary: AccountCollectionSummary | null = null;
  if (params.tab === "colecao") {
    try {
      collectionCatalog = await getCollectionCatalog();
      collectionSummary = await getAccountCollection(session.accountId, collectionCatalog);
    } catch {
      collectionCatalog = null;
      collectionSummary = null;
    }
  }
  return (
    <>
      <section className="page-hero page-hero-art account-hero">
        <div className="container">
          <span className="eyebrow">Área do jogador</span>
          <h1>Minha Conta</h1>
          <p>Gerencie seus personagens, acompanhe o Banco de Joias e o mercado, e cuide da segurança da conta.</p>
        </div>
      </section>
      <section className="container section" style={{ paddingTop: 10 }}>
        <Suspense fallback={<div className="panel empty">Carregando...</div>}>
          <AccountClient
            account={{
              loginName: summary.loginName,
              email: summary.email,
              registrationDate: summary.registrationDate,
              vipTier: summary.vipTier,
              vipTierName: summary.vipTierName,
              vipExpiresAt: summary.vipExpiresAt,
              jewelBank: summary.jewelBank,
              pendingDeliveries: summary.pendingDeliveries,
            }}
            characters={characters as AccountCharacterView[]}
            ownListings={ownListings}
            deliveries={deliveries}
            bestiaryBooks={bestiaryBooks}
            bestiaryCharacter={params.character}
            bestiaryTier={params.tier}
            bestiaryQuery={params.q}
            passiveCatalog={passiveCatalog}
            passiveTrees={passiveTrees}
            collectionCatalog={collectionCatalog}
            collectionSummary={collectionSummary}
          />
        </Suspense>
      </section>
    </>
  );
}
