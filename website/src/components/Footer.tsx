import Link from "next/link";
import { site } from "@/config/site";
import { Emblem } from "./Emblem";
import { WebClientLink } from "./WebClientLink";

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <div className="footer-mark">
            <Emblem className="footer-emblem" />
            <div>
              <strong>{site.name}</strong>
              <small>{site.season} · OpenMU</small>
            </div>
          </div>
          <p className="footer-note">
            Servidor Medium-Hard sem venda de poder. Progressão justa, economia em Zen e Joias, client 60+ FPS no PC e no navegador.
          </p>
        </div>

        <div className="footer-col">
          <h4>Jogar</h4>
          <WebClientLink>Client Web</WebClientLink>
          <Link href="/downloads">Baixar Client PC</Link>
          <Link href="/register">Criar Conta</Link>
          <Link href="/account">Minha Conta</Link>
        </div>

        <div className="footer-col">
          <h4>Mundo</h4>
          <Link href="/rankings">Ranking</Link>
          <Link href="/market">Mercado</Link>
          <Link href="/dungeons">Dungeons</Link>
          <Link href="/craft">Sistema de Craft</Link>
        </div>

        <div className="footer-col">
          <h4>Guias &amp; Sistemas</h4>
          <Link href="/docs/drops">Lista de Drops</Link>
          <Link href="/docs/arvore-passiva">Árvore Passiva</Link>
          <Link href="/docs/colecao">Coleção da Forja</Link>
          <Link href="/docs">Documentação</Link>
          <Link href="/bestiary">Bestiário</Link>
          <Link href="/battlepass">Passe da Forja</Link>
          <Link href="/vip">VIP &amp; Baús</Link>
        </div>
      </div>

      <div className="container footer-bottom">
        <span>{site.name} · {site.season}</span>
        <span>Rates: EXP {site.rates.experience} · Master {site.rates.masterExperience} · Zen {site.rates.zen}</span>
      </div>
    </footer>
  );
}
