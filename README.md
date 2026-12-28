# MU FORJA

Monorepo privado do servidor **MU FORJA** (MU Online Season 6, para um grupo de amigos): servidor OpenMU, cliente desktop MuMain, site, cliente web, launcher e o schema customizado do banco, tudo em um só lugar.

> 📘 **Regras e padrões do projeto:** leia o **[`AGENTS.md`](./AGENTS.md)** — o manual completo de engenharia e para agentes de IA (UI in-game, game design, site, launcher, build, deploy e segurança).

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `server/` | Servidor **OpenMU** (C# / .NET 10 + PostgreSQL 16), com os plugins customizados do MU FORJA (comandos, VIP, marketplace, Banco de Joias, Bestiário/Pets, Dungeons, Battle Pass, Arena, guarda de versão do cliente etc.) e o script `scripts/export-hotspot-markers.ps1`. |
| `client/` | Cliente desktop **Mutizens/MuMain** (C++20 / CMake / RmlUi, 60+ FPS), com as janelas MU FORJA, o minimapa do `Tab` com marcadores de hotspots e clique para andar, e o **Livro de Receitas** da Chaos Machine. |
| `website/` | Site **OpenMuSite** (Next.js 16.5): cadastro, login, conta, rankings, notícias, Marketplace e loja `/vip`. Roda na porta 3001. |
| `web-client/` | Cliente web **OpenMuWebClient** (Babylon.js / TypeScript / Vite / Bun), com proxy WS-TCP (porta 3000), registro, marketplace e cash shop. |
| `launcher/` | **MuForjaLauncher** (WPF / .NET 10): launcher com atualização automática por patches verificados com SHA-256. |
| `database/` | Schema `custom` do PostgreSQL (`custom_schema.sql`) e triggers customizados (`custom_triggers.sql`, incluindo `trg_unlock_all_classes`), somente DDL, sem dados de usuários. |

## Principais recursos customizados

- **Bestiário + Mini-Mob Pets:** cada monstro pode ser desbloqueado como mini-pet após muitas kills; progresso por personagem e bônus passivos permanentes.
- **Battle Pass:** duas trilhas, balanceado para cerca de 20 dias, com missões diárias e semanais.
- **Dungeons (`Cripta da Forja`, T1–T5):** janela dedicada na tecla `D`, waves + boss `Lorde Gorgon`, limite diário (1 Free / 3 VIP) e ranking Solo/Party.
- **VIP & Baús Remove-Only:** VIP de tier único (Free vs VIP) com bônus de EXP, reset, baús, Chaos Machine e Joias; ao expirar, os baús extras ficam em modo somente retirada.
- **100 Resets + EXP Dinâmica:** progressão Medium-Hard com curva de EXP que diminui conforme os resets.
- **Minimapa no `Tab` + Click-to-Walk:** marcadores de hotspots, radar procedural para mapas sem minimapa e caminho automático por A*.
- **Livro de Receitas da Chaos Machine:** painel acoplado com as 33 receitas, ingredientes e chances de sucesso.
- **Banco de Joias** na tecla `J` e **Boss HUD** compacto com telegraphs no chão.
- **Launcher com auto-update:** atualiza a si mesmo e o cliente inteiro, com guarda de versão no cliente e no servidor.
- **Site:** Marketplace com Paperdoll e inventário 8×8, loja `/vip`, e Bestiário/Battle Pass privados dentro de `/account`.

## Regras principais (resumo)

O detalhamento completo está no **[`AGENTS.md`](./AGENTS.md)**.

- **Idioma:** interface, mensagens, site e documentação em Português (PT-BR), com arquivos em UTF-8 sem BOM.
- **UI in-game:** zero texto verde; paleta original do MU (dourado, creme, âmbar, carmesim); molduras nativas e escala tipográfica de 8–10px nos painéis acoplados; funcionar nos temas `legacy` (padrão) e `modern`; declarar `display` explicitamente no RmlUi; usar modelos 3D/sprites reais, nunca placeholders coloridos.
- **Atalhos fixos:** `J` Banco de Joias, `D` Dungeons, `Tab` Minimapa — não duplicar nem colidir.
- **Balanceamento:** seguir as regras de VIP, baús Remove-Only, curva de 100 resets, Bestiário, Battle Pass e Dungeons descritas no `AGENTS.md`.
- **Privacidade:** progresso de Bestiário e Battle Pass só para a própria conta autenticada.
- **Patches:** publicar mudanças do cliente via `launcher/publish-patch.ps1` e conferir os SHA-256 do `manifest.json`.
- **Segurança:** nunca commitar segredos (usar `.env.example`), fazer backup em `D:\dev\backups\<tarefa>\` antes de sobrescrever arquivos críticos e manter `database/` somente com schema.

## Build e execução

- **Cliente:** CMake; veja [`client/README.md`](./client/README.md) e `client/docs/build/README.md`. No fluxo atual, o `Main.exe` é cross-compilado com MinGW/Ninja, copiado para o cliente instalado e publicado como patch.
- **Servidor:** `dotnet build` na solução do OpenMU em `server/` (requer .NET 10 e PostgreSQL 16).
- **Site:** em `website/`, `npm install` e depois `npm run dev` (porta 3001) ou `npm run build`.
- **Web client:** em `web-client/`, `bun install`, `bun run dev`, `bun run proxy` e `bun run build`.
- **Launcher:** `dotnet build` em `launcher/`.
- **Publicar patch do cliente:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File launcher\publish-patch.ps1
  ```

## Observações

- Arquivos de ambiente reais (`.env`, `.env.local`) não são versionados. Use os `.env.example` como modelo (apenas placeholders, nunca senhas reais).
- As dependências de terceiros do cliente (SDL e RmlUi) estão incluídas diretamente em `client/src/ThirdParty/`. O submódulo `imgui` não estava baixado na cópia de origem.
- Para aplicar o banco customizado em uma base OpenMU existente: `psql -d openmu -f database/custom_schema.sql` e depois `psql -d openmu -f database/custom_triggers.sql`.
