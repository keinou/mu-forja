import Link from "next/link";
import { WebClientLink } from "@/components/WebClientLink";
import { ForgeEmbers } from "@/components/ForgeEmbers";
import { ForgeDivider } from "@/components/ForgeDivider";
import { LiveWorldStrip } from "@/components/LiveWorldStrip";
import { ForgeBench } from "@/components/ForgeBench";
import { ClassShowcase } from "@/components/ClassShowcase";
import { MuItemHover, MuItemSprite } from "@/components/MuItem";
import { itemRarityClass } from "@/lib/itemStyle";
import { topCharacters, topGuilds } from "@/lib/rankings";
import { fetchServerStatus } from "@/lib/status";
import { marketOverview, type MarketListing } from "@/lib/market";
import { portraitFor } from "@/lib/portraits";
import { site } from "@/config/site";

export const dynamic = "force-dynamic";

const currencyLabel: Record<string, string> = {
  zen: "Zen",
  bless: "Bless",
  soul: "Soul",
  chaos: "Chaos",
  life: "Life",
  creation: "Creation",
};

export default async function Home() {
  let characters: Awaited<ReturnType<typeof topCharacters>> = [];
  let guilds: Awaited<ReturnType<typeof topGuilds>> = [];
  let listings: MarketListing[] = [];
  const status = await fetchServerStatus();
  try {
    [characters, guilds] = await Promise.all([topCharacters(6), topGuilds(4)]);
  } catch {
    characters = [];
  }
  try {
    const ov = (await marketOverview({})) as { listings?: MarketListing[] };
    listings = (ov.listings ?? []).slice(0, 6);
  } catch {
    listings = [];
  }

  return (
    <>
      <section className="hero-stage">
        <div className="hero-backdrop" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/hero-banner.webp" alt="" />
        </div>
        <ForgeEmbers density="hero" />

        <div className="container hero-grid">
          <div className="hero-copy">
            <h1 className="hero-metal-title">
              A Forja de <span>Lorencia</span>,<br />sem atalhos.
            </h1>
            <div className="hero-title-rule" aria-hidden="true" />
            <p className="hero-lead">
              Experiência {site.rates.experience} até 100 resets, Árvore Passiva com 308 nós, Bestiário com mini-pets 3D e Mercado em custódia por Zen ou Joias — no navegador ou no Client PC a 60+ FPS.
            </p>
            <div className="hero-actions">
              <WebClientLink className="btn btn-ember btn-lg btn-sheen">Jogar no Navegador</WebClientLink>
              <Link href="/downloads" className="btn btn-glass btn-lg">Baixar Client PC</Link>
              <Link href="/register" className="btn btn-outline btn-lg">Criar Conta</Link>
            </div>
          </div>

          <LiveWorldStrip initialOnline={status.online} initialPlayers={status.players} />
        </div>
      </section>

      <ForgeDivider />
      <ForgeBench />
      <ForgeDivider />

      <section className="world">
        <div className="container world-layout">
          <div className="world-card etched-panel">
            <span className="corner-rivet tl" aria-hidden="true" />
            <span className="corner-rivet tr" aria-hidden="true" />
            <div className="world-head">
              <div>
                <h2>Top Heróis</h2>
                <p className="world-sub">Líderes atuais de Lorencia</p>
              </div>
              <Link href="/rankings" className="world-link">Ver ranking →</Link>
            </div>
            {characters.length === 0 ? (
              <p className="empty">Nenhum personagem no ranking ainda.</p>
            ) : (
              <ol className="ledger">
                {characters.map((c) => (
                  <li key={c.name} className={c.rank <= 3 ? "top-" + c.rank : ""}>
                    <span className="ledger-pos">#{c.rank}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={portraitFor(c.family)} alt="" width={42} height={42} />
                    <span className="ledger-who">
                      <b>{c.name}</b>
                      <small>{c.className}</small>
                    </span>
                    <span className="ledger-num">
                      <b>{c.level}</b>
                      <small>Lv</small>
                    </span>
                    <span className="ledger-num">
                      <b>{c.resets}</b>
                      <small>Resets</small>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="guild-foot">
              <span>Guildas ativas:</span>
              <b>{guilds.length === 0 ? "nenhuma formada ainda" : guilds.map((g) => g.name).join(" · ")}</b>
            </div>
          </div>

          <div className="world-card etched-panel">
            <span className="corner-rivet tl" aria-hidden="true" />
            <span className="corner-rivet tr" aria-hidden="true" />
            <div className="world-head">
              <div>
                <h2>Vitrine do Mercado</h2>
                <p className="world-sub">Custódia anti-dupe em Zen e Joias</p>
              </div>
              <Link href="/market" className="world-link">Abrir mercado →</Link>
            </div>
            {listings.length === 0 ? (
              <div className="vitrine-empty">
                <div className="vitrine-jewels" aria-hidden="true">
                  <span className="jewel-orb"><MuItemSprite group={14} number={13} alt="" /></span>
                  <span className="jewel-orb"><MuItemSprite group={14} number={14} alt="" /></span>
                  <span className="jewel-orb"><MuItemSprite group={12} number={15} alt="" /></span>
                  <span className="jewel-orb"><MuItemSprite group={14} number={16} alt="" /></span>
                  <span className="jewel-orb"><MuItemSprite group={14} number={22} alt="" /></span>
                </div>
                <p>Nenhum item anunciado agora. Abra Minha Conta, clique em qualquer item da grade 8×8 e anuncie em 1 clique.</p>
                <Link href="/market?vender=1" className="btn btn-glass">Anunciar um item</Link>
              </div>
            ) : (
              <ul className="vitrine">
                {listings.map((l) => {
                  const mu = {
                    name: l.itemName,
                    level: l.itemLevel,
                    group: l.itemGroup,
                    number: l.itemNumber,
                    durability: l.durability,
                    skill: l.hasSkill,
                    luck: l.hasLuck,
                    optionLevel: l.optionLevel,
                    excellentCount: l.excellentCount,
                    ancient: l.isAncient,
                    sockets: l.socketCount,
                    summary: l.optionsSummary,
                  };
                  return (
                    <li key={l.id}>
                      <div className={"vitrine-slot " + itemRarityClass(mu)}>
                        <MuItemHover item={mu} className="vitrine-sprite">
                          <MuItemSprite group={l.itemGroup} number={l.itemNumber} level={l.itemLevel} alt={l.itemName} />
                          {l.itemLevel > 0 ? <span className="inv-lvl">+{l.itemLevel}</span> : null}
                        </MuItemHover>
                      </div>
                      <span className="vitrine-meta">
                        <b>{l.itemName}{l.itemLevel > 0 ? " +" + l.itemLevel : ""}</b>
                        <small>por {l.seller}</small>
                      </span>
                      <span className="vitrine-price">
                        {l.price.toLocaleString("pt-BR")} {currencyLabel[l.currency] ?? l.currency}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <ForgeDivider />
      <ClassShowcase />
      <ForgeDivider />

      <section className="features-band">
        <div className="container">
          <div className="endgame-mosaic">
            <div className="mosaic-main etched-panel">
              <span className="corner-rivet tl" aria-hidden="true" />
              <span className="corner-rivet tr" aria-hidden="true" />
              <h2>Bestiário 3D &amp; Progressão Permanente</h2>
              <p>
                Abata monstros para completar o Bestiário da sua conta, desbloqueie mini-pets 3D que seguem seu personagem nos dois clients e acumule bônus permanentes + pontos para a Árvore Passiva.
              </p>
              <div className="features-links">
                <Link href="/account?tab=bestiary" className="btn btn-ember btn-sm btn-sheen">Abrir Bestiário</Link>
                <Link href="/docs/arvore-passiva" className="btn btn-glass btn-sm">Árvore Passiva</Link>
                <Link href="/battlepass" className="btn btn-glass btn-sm">Passe da Forja</Link>
              </div>
              <ul className="pet-plates">
                <li>
                  <span className="pet-plate rar-gold"><MuItemSprite group={13} number={0} alt="Guardian Angel" /></span>
                  <b>Guardian Angel</b>
                  <small>Defesa &amp; Pet</small>
                </li>
                <li>
                  <span className="pet-plate rar-gold"><MuItemSprite group={13} number={1} alt="Imp" /></span>
                  <b>Imp</b>
                  <small>Ataque &amp; Pet</small>
                </li>
                <li>
                  <span className="pet-plate rar-gold"><MuItemSprite group={13} number={3} alt="Horn of Dinorant" /></span>
                  <b>Dinorant</b>
                  <small>Montaria</small>
                </li>
                <li>
                  <span className="pet-plate rar-gold"><MuItemSprite group={13} number={37} alt="Horn of Fenrir" /></span>
                  <b>Fenrir</b>
                  <small>Endgame</small>
                </li>
              </ul>
            </div>

            <div className="mosaic-side">
              <div className="mosaic-tile etched-panel">
                <h3>Cripta da Forja T1–T5</h3>
                <p>Instância diária solo ou em party com ranking de speedrun, mecânica de escudo no T4/T5 e loot garantido de joias.</p>
                <Link href="/dungeons" className="world-link">Ver ranking da Cripta →</Link>
              </div>
              <div className="mosaic-tile etched-panel">
                <h3>VIP Justo &amp; Baús Extras</h3>
                <p>Plano único de R$ 10,00 com conforto e baús extras em modo somente retirada ao expirar — zero poder em PvP.</p>
                <Link href="/vip" className="world-link">Conhecer VIP &amp; Baús →</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
