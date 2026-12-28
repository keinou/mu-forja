import Link from "next/link";
import { WebClientLink } from "@/components/WebClientLink";
import { LiveWorldStrip } from "@/components/LiveWorldStrip";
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
        <div className="container hero-content">
          <div className="hero-copy">
            <div className="hero-pill">
              <span className="hero-pill-dot" aria-hidden="true" />
              <span>{site.season} · Sem Pay-to-Win</span>
            </div>
            <h1>
              Forje sua lenda em <span>Lorencia.</span>
            </h1>
            <p className="hero-lead">
              Experiência {site.rates.experience} por resets (Medium-Hard, até 100 resets), Bestiário que desbloqueia mini-pets 3D e Mercado com custódia anti-dupe em Zen ou Joias — jogue direto no navegador ou no Client PC.
            </p>
            <div className="hero-actions">
              <WebClientLink className="btn btn-ember btn-lg">Jogar no Navegador</WebClientLink>
              <Link href="/register" className="btn btn-glass btn-lg">Criar Conta</Link>
              <Link href="/downloads" className="btn btn-outline btn-lg">Baixar Client PC</Link>
            </div>
          </div>
        </div>
        <LiveWorldStrip initialOnline={status.online} initialPlayers={status.players} />
      </section>

      <ClassShowcase />

      <section className="world">
        <div className="container world-layout">
          <div className="world-card">
            <div className="world-head">
              <div>
                <h2>Top Heróis</h2>
                <p className="world-sub">Líderes atuais do servidor</p>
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

          <div className="world-card">
            <div className="world-head">
              <div>
                <h2>Vitrine do Mercado</h2>
                <p className="world-sub">Escrow atômico em Zen e Joias</p>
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

      <section className="features-band">
        <div className="container">
          <div className="features-card">
            <div className="features-copy">
              <h2>Bestiário, Mini-Pets & Progressão</h2>
              <p>
                Abata monstros para completar o Bestiário da sua conta, desbloqueie mini-pets 3D que seguem seu personagem nos dois clients e acumule bônus permanentes sem precisar gastar dinheiro real.
              </p>
              <div className="features-links">
                <Link href="/account?tab=bestiary" className="btn btn-ember btn-sm">Abrir Bestiário</Link>
                <Link href="/battlepass" className="btn btn-glass btn-sm">Passe da Forja</Link>
                <Link href="/vip" className="btn btn-glass btn-sm">VIP Justo</Link>
                <Link href="/craft" className="btn btn-glass btn-sm">Sistema de Craft</Link>
              </div>
            </div>
            <ul className="pet-plates">
              <li>
                <span className="pet-plate rar-gold"><MuItemSprite group={13} number={0} alt="Guardian Angel" /></span>
                <b>Guardian Angel</b>
                <small>Defesa & Pet</small>
              </li>
              <li>
                <span className="pet-plate rar-gold"><MuItemSprite group={13} number={1} alt="Imp" /></span>
                <b>Imp</b>
                <small>Ataque & Pet</small>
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
        </div>
      </section>
    </>
  );
}
