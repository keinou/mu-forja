# MU FORJA

Monorepo privado do servidor **MU FORJA**: servidor OpenMU, cliente desktop MuMain, site, cliente web, launcher e o schema customizado do banco, tudo em um só lugar.

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `server/` | Servidor **OpenMU** (C#/.NET), com os plugins customizados do MU FORJA (comandos, VIP, marketplace, baú de joias, mascotes, dungeons, Battle Pass, Arena etc.) e o script `scripts/export-hotspot-markers.ps1`. |
| `client/` | Cliente desktop **MuMain** (C++/CMake), com as janelas MU FORJA, o minimapa do `Tab` com marcadores de hotspots e clique para andar, e o **Livro de Receitas** da Chaos Machine. |
| `website/` | Site **OpenMuSite** (Next.js): cadastro, login, conta, rankings e notícias. |
| `web-client/` | Cliente web **OpenMuWebClient** (TypeScript/Vite), com proxy, registro, marketplace e cash shop. |
| `launcher/` | **MuForjaLauncher** (WPF/.NET): launcher com atualização automática por patches. |
| `database/` | Schema `custom` do PostgreSQL (`custom_schema.sql`) e triggers customizados (`custom_triggers.sql`), somente DDL, sem dados de usuários. |

## Observações

- Arquivos de ambiente reais (`.env`, `.env.local`) não são versionados. Use os `.env.example` como modelo.
- As dependências de terceiros do cliente (SDL e RmlUi) estão incluídas diretamente em `client/src/ThirdParty/`. O submódulo `imgui` não estava baixado na cópia de origem.
- Para aplicar o banco customizado em uma base OpenMU existente: `psql -d openmu -f database/custom_schema.sql` e depois `psql -d openmu -f database/custom_triggers.sql`.