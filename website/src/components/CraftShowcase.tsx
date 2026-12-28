import Link from "next/link";
import { Corners } from "./Corners";

export function CraftShowcase({ full = false }: { full?: boolean }) {
  return (
    <div className="panel panel-ornate craft">
      <Corners />
      <div className="craft-grid">
        <div>
          <span className="eyebrow">Sistema exclusivo</span>
          <h2 className="section-title" style={{ textAlign: "left" }}>Forja de Itens</h2>
          <p style={{ color: "var(--muted)", fontSize: 17 }}>
            Aqui o item não termina quando dropa. No {""}
            <strong style={{ color: "var(--gold-bright)" }}>sistema de craft</strong> você combina materiais, joias e essências
            para modificar seus equipamentos: novas opções, atributos raros e visuais únicos, tudo com código aberto no OpenMU.
          </p>
          <div className="steps">
            <div className="step">
              <div className="step-n"><span>I</span></div>
              <div><h4>Colete</h4><p>Materiais, joias e essências espalhados pelos mapas e eventos.</p></div>
            </div>
            <div className="step">
              <div className="step-n"><span>II</span></div>
              <div><h4>Combine</h4><p>Receitas próprias que definem o resultado e a chance de sucesso.</p></div>
            </div>
            <div className="step">
              <div className="step-n"><span>III</span></div>
              <div><h4>Modifique</h4><p>Adicione, troque ou evolua opções do item — inclusive atributos que não existem no MU clássico.</p></div>
            </div>
          </div>
          {!full && (
            <div style={{ marginTop: 30 }}>
              <Link href="/craft" className="btn btn-ghost">Conhecer o Craft</Link>
            </div>
          )}
        </div>
        <div className="forge" aria-hidden="true">
          <div className="forge-glow" />
          <div className="forge-ring" />
          <div className="forge-ring r2" />
          <div className="rune" style={{ top: 10, left: "50%", marginLeft: -23 }}>🜂</div>
          <div className="rune" style={{ bottom: 40, left: 20 }}>💎</div>
          <div className="rune" style={{ bottom: 40, right: 20 }}>🜔</div>
          <div className="item-card">
            <div className="item-art">
              <svg width="90" height="120" viewBox="0 0 90 120">
                <defs>
                  <linearGradient id="blade" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fff4d6" />
                    <stop offset="0.5" stopColor="#c9d3e6" />
                    <stop offset="1" stopColor="#5d6478" />
                  </linearGradient>
                  <linearGradient id="hilt" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f3d58c" />
                    <stop offset="1" stopColor="#8a6424" />
                  </linearGradient>
                </defs>
                <path d="M45 4 L54 22 V78 H36 V22 Z" fill="url(#blade)" stroke="#f3d58c" strokeWidth="0.8" />
                <path d="M45 10 V76" stroke="#ffffff" strokeOpacity="0.6" />
                <path d="M18 78 H72 L66 86 H24 Z" fill="url(#hilt)" />
                <rect x="41" y="86" width="8" height="22" fill="#5a1a22" />
                <circle cx="45" cy="112" r="6" fill="url(#hilt)" />
                <circle cx="45" cy="82" r="3.5" fill="#d23a48" stroke="#f3d58c" />
              </svg>
            </div>
            <div className="item-name">Lâmina da Forja +13</div>
            <div className="item-sub">Item modificado · Exemplo</div>
            <ul className="item-opts">
              <li>Dano +48~62</li>
              <li>Velocidade de ataque +25</li>
              <li className="exc">Excelente: dano +10%</li>
              <li className="exc">Excelente: ignora defesa</li>
              <li className="new">Essência Ígnea: queimadura</li>
              <li className="new">Runa Ancestral: +1 slot</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
