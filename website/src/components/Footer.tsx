import Link from "next/link";
import { site } from "@/config/site";
import { Emblem } from "./Emblem";
import { WebClientLink } from "./WebClientLink";

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <div className="brand" style={{ marginBottom: 14 }}>
            <Emblem className="brand-emblem" />
            <span className="brand-name gold-text">{site.name}</span>
          </div>
          <p style={{ color: "var(--muted)", maxWidth: 380, margin: 0 }}>{site.description}</p>
        </div>
        <div>
          <h4>Navegação</h4>
          <ul>
            <li><Link href="/">Início</Link></li>
            <li><Link href="/register">Criar conta</Link></li>
            <li><Link href="/rankings">Ranking</Link></li>
            <li><Link href="/craft">Sistema de Craft</Link></li>
            <li><Link href="/downloads">Downloads</Link></li>
          </ul>
        </div>
        <div>
          <h4>Jogar</h4>
          <ul>
            <li><WebClientLink>Jogar no Navegador</WebClientLink></li>
            <li><Link href="/downloads">Client PC 60+ FPS</Link></li>
          </ul>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} {site.name}. Servidor de fãs, sem vínculo com a Webzen.</span>
        <span>{site.season} · OpenMU</span>
      </div>
    </footer>
  );
}
