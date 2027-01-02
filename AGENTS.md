# AGENTS.md — MU FORJA

> **Fonte única da verdade** para qualquer agente de IA ou desenvolvedor que trabalhe no **MU FORJA**.
> Estas regras são obrigatórias. Em caso de dúvida, siga este arquivo; se algo aqui conflitar com um pedido pontual do Rafael, o pedido mais recente dele prevalece e este arquivo deve ser atualizado.

---

## 1. Visão Geral & Arquitetura do Monorepo

O monorepo fica em `D:\dev\mu-forja` (KarczevskiPC) e é versionado em `https://github.com/keinou/mu-forja` (branch `main`).

| Módulo | Tecnologia | Responsabilidade |
| --- | --- | --- |
| `server/` | **OpenMU** — C# / **.NET 10** + **PostgreSQL 16** | Servidor do jogo e plugins customizados do MU FORJA (comandos, VIP, marketplace, Banco de Joias, Bestiário/Pets, Dungeons, Battle Pass, Arena, guarda de versão do cliente etc.). Inclui `scripts/export-hotspot-markers.ps1`. |
| `client/` | **Mutizens/MuMain** — C++20 / CMake / **RmlUi**, 60+ FPS | Cliente desktop: janelas MU FORJA, minimapa do `Tab`, Livro de Receitas da Chaos Machine, Dungeons, Banco de Joias, Boss HUD. As regras de código próprias do cliente estão em [`client/AGENTS.md`](./client/AGENTS.md) e `client/docs/CODING_RULES.md`. |
| `website/` | **Next.js 16.5** (React 19) | Site: cadastro, login, conta, rankings, notícias, Marketplace, loja `/vip`, Bestiário e Battle Pass dentro de `/account`. Roda na porta **3001**. |
| `web-client/` | **Babylon.js** + Vite + **Bun** (proxy WS-TCP) | Cliente web do MU, com proxy na porta **3000**, registro, marketplace e cash shop. |
| `launcher/` | **WPF / .NET 10** | **MuForjaLauncher** com auto-update por SHA-256 (dele próprio e do cliente inteiro) e `publish-patch.ps1`. |
| `database/` | PostgreSQL (DDL) | `custom_schema.sql` (schema `custom`) e `custom_triggers.sql` (trigger `trg_unlock_all_classes`), **somente schema**, sem dados de jogadores. |

### Idioma

- Interface, mensagens in-game, site e documentação: **Português (PT-BR)** com acentuação correta (`Só craftáveis`, `Poção`, `Opção`, `Inventário`, `Baús`).
- Vocabulário PT-BR: seguir [docs/glossario-ptbr.md](./docs/glossario-ptbr.md). Menu, nunca Cardápio. Grupo, nunca Festa. Guild, Level, Excellent e os nomes de eventos e mapas de MU ficam em inglês. O mapa clássico é Dungeon.
- Arquivos de texto, RML/RCSS, scripts e Markdown devem ser salvos em **UTF-8 sem BOM**. Sempre conferir o encoding depois de editar (acentos virando `Ã§`, `?` ou sumindo indicam encoding errado).

---

## 2. Regras Obrigatórias de UI In-Game (`client/` — RmlUi / MuMain)

### 2.1 ZERO texto verde
- **Regra absoluta** para toda UI customizada do jogo: **nunca** usar texto verde/neon.
- Seguir estritamente a paleta original do MU Online:
  - Dourado: `#ffd866` / `#e8c670` (títulos, destaques, valores importantes).
  - Pergaminho/creme: `#e6dfd0` / `#cccccc` (texto padrão).
  - Âmbar: avisos e estados intermediários.
  - Vermelho/carmesim: alertas, requisitos não atendidos, ingredientes faltando.
  - Cinza escuro: texto secundário/desabilitado.
- Título de janela segue o padrão nativo (branco/claro, como no Inventário).

### 2.2 Tema padrão é `legacy`
- O cliente roda com `RmlTheme=legacy` (`config.ini`).
- Toda janela nova ou editada precisa funcionar impecavelmente **tanto em `themes/legacy/` quanto em `themes/modern/`** (e não quebrar `themes/classic/`).

### 2.3 Molduras nativas do MU Online
- Painéis acoplados (*docked*) de **`190×429`** devem reutilizar `docked_panel_frame.rcss` com a moldura de pedra ornamentada original:
  - `newui_msgbox_back.jpg`, `newui_item_back04`, `newui_item_back02-L`, `newui_item_back02-R`, `newui_item_back03`.
- Manter proporção e **escala tipográfica de `8px`–`10px`**, idênticas às janelas nativas (`Combinação Regular`, `Inventário`).
- Título centralizado; botões de recolher/fechar pequenos e sem cortar o título.

### 2.4 Armadilhas de layout no RmlUi
- **Todo elemento nasce como `display: inline`** por padrão — declarar `display: block` ou `display: flex` explicitamente em seções, linhas, listas e rodapés.
- Preferir **fluxo vertical em coluna flex** (`display: flex; flex-direction: column`) em vez de `position: absolute` empilhado com `top` fixo, evitando sobreposição de abas, filtros e textos.
- Para **colunas alinhadas à direita** (como `%` de sucesso ou contadores `0/1`): usar `display: flex` com largura fixa na coluna direita, **não** `position: absolute; right: ...` (isso já fez valores sumirem).
- Em **tooltips/overlays** dentro de containers com `width: 0; height: 0` no tema `legacy`: declarar `font-family` e dimensões explícitas em pixels.
- Abas devem caber no número de linhas planejado (ex.: Livro de Receitas = 2 linhas fixas); se quebrar linha, reduzir a fonte antes de mexer na moldura.
- Listas longas têm scroll próprio e nunca passam da borda inferior da moldura.
- **Sempre validar visualmente** com screenshot dentro do jogo, comparando com as janelas nativas ao lado, antes de considerar a UI pronta.

### 2.5 Modelos 3D reais
- **Nunca** usar quadrados coloridos de placeholder para monstros, pets ou itens quando houver modelo 3D ou sprite real do MU.

### 2.6 Atalhos e janelas já definidos (não duplicar nem colidir)

| Atalho / local | Função | Regras |
| --- | --- | --- |
| `J` | **Banco de Joias** | Exclusivamente no painel acoplado `J`; não duplicar em `F12` nem na janela `MU FORJA`. |
| `D` | **Janela dedicada de Dungeons** | `Cripta da Forja`, T1–T5, contador `"Restantes hoje: X/Y"`, ranking Solo/Party. |
| `Tab` | **Minimapa** | Marcadores de Hotspots (`HotspotMarkers.txt`), radar procedural `TerrainWall` para mapas sem `mini_map.OZT` (ex.: Arena) e **Click-to-Walk** (A* 8 direções). |
| Chaos Machine | **Livro de Receitas** | Acoplado à esquerda de `INTERFACE_MIXINVENTORY`; 33 receitas auditadas contra `openmu-db` e `Craftings`. |
| Telemetria silenciosa Desktop (Season 106) | **Boss HUD** | Protocolo `@@DG|` para Boss HUD compacto e telegraphs 3D no chão (texturas aditivas nativas do MU). |

---

## 3. Regras de Game Design & Balanceamento (`server/` + `database/`)

### 3.1 VIP de tier único (Free vs VIP)
- **+25%** EXP / Master EXP (multiplicando sobre a curva dinâmica).
- **-25%** de Zen no `/reset`.
- **+2 baús extras**: 3 baús no total no VIP; até **5** no total comprando +2 permanentes na loja `/vip`.
- **+10%** na Chaos Machine e em **todas as Joias**.
- **3 Dungeons diárias** (vs 1 no Free).
- VIP é QoL/conveniência, sem pay-to-win.

### 3.2 Expiração de VIP (Baús) — obrigatório
- Quando o VIP expira, os baús extras do VIP **nunca** bloqueiam a retirada de itens/Zen.
- Eles entram em modo **Remove-Only (somente retirada)**: permite sacar, impede novos depósitos.

### 3.3 Curva Medium-Hard: 100 Resets + EXP Dinâmica
- `/reset`: Lv 400 → Lv 1 (`ReplacePointsByReset: true`).
- Custo: `8M × reset` (`6M × reset` para VIP).

| Resets | EXP | Pontos por reset |
| --- | --- | --- |
| 0–10 RR | `200x` | 350 pts |
| 11–25 RR | `160x` | 300 pts |
| 26–50 RR | `120x` | 275 pts |
| 51–75 RR | `100x` | 225 pts |
| 76–100 RR | `80x` | 200 pts |

- Total de **25.500 pontos em 100 RR**. Master EXP = **50%** do bracket.

### 3.4 Progressão e Mecânicas
- **Classes:** todas as 7 classes (incluindo Summoner e Rage Fighter) desbloqueadas desde o nível 1 (`trg_unlock_all_classes`).
- **Poções:** stack máximo **`255`** (limite de 1 byte do protocolo MU).
- **Jewel of Bless:** base **`80%`** (+10% VIP).
- **Orbs/scrolls de skills:** preços no banco sincronizados com os tooltips do cliente.
- **Bestiário + Mini-Mob Pets:**
  - Rastreado **por personagem** (não por conta).
  - Bônus passivos permanentes, mesmo com o pet desequipado.
  - Pets visíveis em multiplayer para todos os jogadores.
  - Progressão multi-mês: `5k / 12k / 25k / 45k / 75k` kills para monstros normais, `500` golden, `750` boss, `1000` Kundun / Selupan / Nightmare.
- **Battle Pass:** balanceado para **~20 dias** (`800 XP/nível`, cap diário de XP por kill, missões diárias/semanais).
- **Dungeons (`Cripta da Forja`, T1–T5):** mesmas 3 waves + boss `Lorde Gorgon`, com mecânicas progressivas por Tier; AoE com dano real em HP (ignorando SD); loot explícito em `%`.
- **Spots híbridos + Arena:**
  - Cobertura completa de todos os mapas + hotspots densos verificados por BFS.
  - Portas das 12 gaiolas da Arena abertas tanto no servidor (`TerrainData`) quanto no cliente (`EncTerrain7.att`).
  - Comandos `/arena1` .. `/arena12`.
  - Exportação de marcadores via `server/scripts/export-hotspot-markers.ps1`.

---

## 4. Regras de Website, Loja & Privacidade (`website/`)

- **Estética:** Crônica da Forja (pedra carvão quente #0b0908, ferro batido, latão envelhecido #d49b42, brasa #d9521e, Cinzel + Plus Jakarta Sans + JetBrains Mono), zero texto verde, com sprites reais de itens Season 6.
- **Marketplace:** Paperdoll visual + inventário 8×8 e venda 1-click.
- **Privacidade estrita:** `/bestiary` e `/battlepass` são acessíveis **apenas para os personagens da própria conta autenticada**, dentro de `/account`. **Nunca** expor consulta de progresso de outros jogadores.
- **Loja `/vip`:**
  - **VIP Mensal**: 30 dias, R$ 10,00.
  - **2 Baús Extras permanentes**: R$ 10,00 cada, pagamento único.
  - Adapter `PaymentProvider` com fulfillment transacional e idempotente (`SELECT ... FOR UPDATE`).
  - Atualmente em modo `simulated`, pronto para troca por um gateway real.
- **Testes de UI Web:** ao alterar o site, validar automaticamente no navegador (incluindo **Chrome**) até não haver erros de console nem de layout; apresentar screenshots das telas alteradas.
- **Site sempre em sincronia com server/client (obrigatório):** toda mudança no servidor (`server/`, `database/`) ou nos clients (desktop `client/` e web) que afete o que o site mostra (docs, Lista de Drops, comandos, sistemas, VIP/loja, eventos, mapas, rates, Dungeons, Battle Pass, Bestiário etc.) **deve atualizar o site na mesma entrega**. A tarefa só está concluída quando o site reflete a mudança.
- **Reinício do site (porta 3001):** o Launcher usa `/api/status` e `/api/launcher/manifest` dessa porta; cada reinício mostra "Servidor offline" aos jogadores. Rodar `next build` antes e reiniciar **uma única vez**, no final, com downtime de poucos segundos.

---

## 5. Launcher, Patching & Versionamento (`launcher/`)

- Launcher WPF nativo com **auto-update SHA-256** dele próprio e do cliente inteiro, inclusive a partir de uma pasta vazia.
- **IP e URL da API são fixos (hardcoded)** no Launcher (`LauncherSettings.cs`) — sem opções editáveis pelo usuário final.
- **Guarda de versão em 2 camadas:**
  1. O cliente valida a versão no startup, na reconexão e a cada 2 minutos.
  2. O OpenMU valida o `manifest.json` em tempo real via `/__cver` (`ClientPatchVersionGuardPlugIn`).
- **Sempre** publicar mudanças de `Main.exe`, RML/RCSS ou `Data/` via `publish-patch.ps1` e conferir os hashes SHA-256 em `manifest.json`:
  ```powershell
  powershell -ExecutionPolicy Bypass -File D:\dev\MuForjaLauncher\publish-patch.ps1
  powershell -ExecutionPolicy Bypass -File D:\dev\MuForjaLauncher\publish-patch.ps1 -RebuildBasePack
  ```
- Versões de patch seguem o formato `AAAA.MM.DD.HHMM`.

---

## 6. Fluxo de Build, Deploy & Segurança Operacional

### 6.1 Compilação do cliente (`MuMain`)
1. Cross-compile via **MinGW/Ninja** no ambiente Linux: `/workspace/mumain/MuMain/build-mingw` → `ninja Main`.
2. Deploy do `Main.exe` e dos assets para `D:\dev\MuClient`.
3. Sincronizar o fonte em `D:\dev\MuMain`.
4. Publicar o patch (`publish-patch.ps1`) e conferir o `manifest.json`.
5. Se o jogo estiver aberto durante a cópia, é preciso fechar e reabrir o `Main.exe` (ou atualizar pelo Launcher).

### 6.2 Servidor e site
- Servidor: `dotnet build` na solução do OpenMU em `server/` (PostgreSQL 16 via Docker).
- Site: `npm run dev` / `npm run build` em `website/` (porta 3001).
- Web client: `bun run dev`, `bun run proxy`, `bun run build`, `bun test` em `web-client/`.

### 6.3 Segurança de arquivos e processos em `KarczevskiPC`
- **NUNCA** tocar em `D:\dev\MuClient - Copia`.
- **NUNCA** derrubar as portas **`3000`** (WS-TCP proxy), **`3001`** (Website Next.js) ou **`5173`** (Web Client Vite) sem pedido explícito.
- **Sempre** fazer backup em `D:\dev\backups\<tarefa>\` antes de sobrescrever binários, arquivos de terreno ou tabelas críticas.
- **Segredos:** nunca commitar `.env` reais, senhas de banco, tokens ou chaves privadas no Git (usar `.env.example`).
- **Banco de dados:** manter `database/custom_schema.sql` e `database/custom_triggers.sql` sempre *schema-only* (zero `INSERT`/`COPY` de dados de jogadores).

### 6.4 Git & Monorepo
- Manter o monorepo em `D:\dev\mu-forja` sincronizado com as pastas de trabalho (`D:\dev\MuMain`, `D:\dev\MuClient` etc.) ao concluir marcos relevantes.
- Sem `.git` aninhado nas subpastas, sem binários > 45 MB e com commits descritivos.
- Push sempre para `origin main` de `keinou/mu-forja`.

### 6.5 Autonomia e estilo de trabalho
- Executar build, testes e verificações de ponta a ponta de forma **autônoma**, sem ficar pedindo confirmação para comandos rotineiros.
- Perguntar apenas antes de ações **destrutivas/irreversíveis** ou decisões de produto em aberto.
- Comunicação com o Rafael em **Português (PT-BR)**; em mudanças de UI, mostrar screenshots do resultado.

### 6.6 Deploy em VPS e segurança de rede
- Antes de subir o MU FORJA numa VPS, seguir docs/deploy-vps-seguranca.md (portas expostas x locais, firewall ufw/nftables/Windows, Postgres em 127.0.0.1, layout de segredos, chave de assinatura do Launcher, HTTPS). Scripts: scripts/vps-firewall-linux.sh, scripts/windows-firewall-hardening.ps1.
