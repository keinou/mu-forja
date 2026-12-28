import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/config/site";
import { WebClientLink } from "@/components/WebClientLink";
import { Corners } from "@/components/Corners";

export const metadata: Metadata = { title: `Downloads — ${site.name}` };

export default function DownloadsPage() {
  return (
    <>
      <section className="page-hero page-hero-art">
        <div className="container">
          <span className="eyebrow">Prepare-se para a batalha</span>
          <h1>Downloads</h1>
          <p>Escolha como jogar {site.name}: pelo navegador ou com o client para PC.</p>
        </div>
      </section>
      <section className="container" style={{ paddingBottom: 40 }}>
        <div className="grid-3">
          <div className="panel panel-ornate dl-card">
            <Corners />
            <div className="feature-icon">🖥</div>
            <div className="dl-meta"><span className="tag">Windows</span><span className="tag">60+ FPS</span></div>
            <h3>Client PC (MuMain)</h3>
            <p>Client moderno com 60+ FPS, VSync e widescreen. Já instalado neste servidor em <code>{site.pcClientPath}</code>; abra pelo launcher em <code>{site.pcClientPath}\\Launcher</code>.</p>
            <span className="btn btn-ghost" style={{ opacity: 0.7, cursor: "default" }}>Pacote para download em breve</span>
          </div>
          <div className="panel panel-ornate dl-card">
            <Corners />
            <div className="feature-icon">⟳</div>
            <div className="dl-meta"><span className="tag">Windows</span><span className="tag">Auto-update</span></div>
            <h3>MU FORJA Launcher</h3>
            <p>Basta baixar o <strong>MU FORJA Launcher</strong> em uma pasta vazia e abrir — ele baixa e atualiza o client inteiro automaticamente!</p>
            <a className="btn btn-gold" href="/api/launcher/file?path=MU-FORJA-Launcher.exe" download="MU-FORJA-Launcher.exe">Baixar MU FORJA Launcher</a>
          </div>
          <div className="panel panel-ornate dl-card">
            <Corners />
            <div className="feature-icon">◈</div>
            <div className="dl-meta"><span className="tag">Sem instalação</span><span className="tag">PC e celular</span></div>
            <h3>Jogar no Navegador</h3>
            <p>Entre direto pelo navegador com o client web. Funciona neste PC e em outros computadores da rede local.</p>
            <WebClientLink className="btn btn-crimson">Jogar no Navegador</WebClientLink>
          </div>
        </div>
        <div className="panel req">
          <h3>Ainda não tem conta?</h3>
          <p style={{ color: "var(--muted)", marginTop: 0 }}>Crie sua conta gratuitamente e use o mesmo login no client PC e no navegador.</p>
          <Link href="/register" className="btn btn-gold btn-sm">Criar Conta</Link>
        </div>
        <div className="panel req" id="comandos">
          <h3>Guia de Comandos</h3>
          <ul className="cmd-list">
            <li><code>/reset</code> — faz reset no nível 400 (até 100 resets; pontos por reset: 350 nos resets 1–10, 300 nos 11–25, 275 nos 26–50, 225 nos 51–75 e 200 nos 76–100; custo 8.000.000 × número do reset, VIP -25%).</li>
            <li><code>/resetinfo</code> — mostra o próximo reset, o custo em Zen (já com desconto VIP), os pontos e a faixa atual de EXP dinâmica.</li>
            <li><code>/addstr</code>, <code>/addagi</code>, <code>/addvit</code>, <code>/addene</code>, <code>/addcmd</code> — distribui pontos livres.</li>
            <li><code>/resetstats</code> — devolve os pontos investidos para redistribuir.</li>
            <li><code>/pkclear</code> — limpa o status PK pagando Zen.</li>
            <li><code>/post &lt;mensagem&gt;</code> — mensagem global no servidor.</li>
            <li><code>/bestiary</code>, <code>/pet &lt;nome|número&gt;</code>, <code>/pet off</code> — Bestiário e mini-mob pet.</li>
            <li><code>/pass</code>, <code>/pass claim</code> — Passe da Forja.</li>
            <li><code>/vip</code> — status VIP da conta.</li>
            <li><code>/jbank</code>, <code>/sell</code>, <code>/market</code>, <code>/market claim</code> — Banco de Joias e Mercado.</li>
          </ul>
          <p style={{ color: "var(--muted)" }}>Dentro do jogo, use <strong>F8</strong> Bestiário, <strong>F9</strong> Passe, <strong>F10</strong> VIP e <strong>F11</strong> Mercado.</p>
        </div>
      </section>
    </>
  );
}
