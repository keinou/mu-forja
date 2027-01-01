# Deploy em VPS — Segurança do MU FORJA

> Preparado em 01/01/2027 a partir da auditoria de segurança (SEC-01 a SEC-08).
> **Nada aqui foi aplicado no PC KarczevskiPC além do que está indicado como "já aplicado".**
> Este documento é o mapa para quando o servidor subir numa VPS. Nenhum valor de segredo aparece aqui.

## 1. Estado atual no KarczevskiPC (referência)

| Item | Estado |
|---|---|
| PostgreSQL (Docker openmu-db) | **Já aplicado:** publicado só em 127.0.0.1:5432, senha do postgres rotacionada (guardada em arquivo fora do git). |
| Painel admin OpenMU (porta 80) | **Já aplicado:** escuta só em 127.0.0.1:80 (ASPNETCORE_URLS no start-mu-forja.ps1). Ainda **sem usuário admin criado** — criar o primeiro usuário no painel. |
| Firewall do Windows | **Não aplicado** (decisão do Rafael). Regras prontas em scripts/windows-firewall-hardening.ps1. |
| Site (APIs) | **Já aplicado:** sessão obrigatória em mercado/pets/bestiário/passe/VIP, PIX simulado desativado, webhook com segredo, rate limit no login. |
| Launcher | **Já aplicado:** manifesto assinado (ECDSA P-256 + SHA-256). |

## 2. Portas: expor x manter local

| Porta | Serviço | VPS |
|---|---|---|
| 44405 | Connect server (web S6) | **Expor** (ou só via proxy do web client) |
| 44406 | Connect server (MuMain) | **Expor** |
| 45901–45906 | Game servers | **Expor** |
| 45980 | Chat server | **Expor** |
| 443 | HTTPS (site, APIs, patches do Launcher) via reverse proxy | **Expor** |
| 80 | Painel admin OpenMU | **Manter local** (127.0.0.1). Acesso por túnel SSH. Nunca publicar. |
| 3001 | Site Next.js | **Manter local**; publicar só pelo reverse proxy em 443 |
| 3000 | Proxy WebSocket do web client | Manter local; publicar via reverse proxy (wss) se o web client for usado |
| 3002 | Presence/tickets do web client | **Manter local** (loopback) |
| 5173 | Vite dev do web client | **Não usar em produção**; servir build estático |
| 5432 | PostgreSQL | **Manter local** (127.0.0.1) |
| 22 | SSH | Expor só com chave, sem login por senha; idealmente restrito por IP |

## 3. Banco de dados

- Docker: publicar como -p 127.0.0.1:5432:5432 (nunca -p 5432:5432).
- Senha forte e única para o postgres; guardar fora do repositório.
- OpenMU lê DB_ADMIN_PW / DB_ADMIN_USER / DB_HOST do ambiente (só substitui a senha padrão nas conexões do usuário postgres).
- Site lê DATABASE_URL do .env.local.
- Fazer pg_dump antes de qualquer troca de senha ou de bind.

## 4. Firewall — Linux (VPS)

Script pronto: scripts/vps-firewall-linux.sh (ufw).

~~~bash
sudo bash scripts/vps-firewall-linux.sh
~~~

Equivalente nftables (entrada):

~~~nft
table inet filter {
  chain input {
    type filter hook input priority 0; policy drop;
    ct state established,related accept
    iif "lo" accept
    tcp dport 22 accept
    tcp dport { 80, 443 } accept          # 80 só para redirecionar/ACME do reverse proxy
    tcp dport { 44405, 44406, 45901-45906, 45980 } accept
    # 3001, 3000, 3002, 5173, 5432 e o painel admin NÃO entram aqui
  }
}
~~~

Atenção: o Docker escreve suas próprias regras e pode furar o ufw. Por isso o Postgres deve ser publicado em 127.0.0.1.

## 5. Firewall — Windows

Script pronto: scripts/windows-firewall-hardening.ps1 (rodar como Administrador).
Ele libera só as portas do jogo, do site público e do proxy para LAN/ZeroTier e bloqueia entrada remota em 80 e 5432.

## 6. Segredos (layout, sem valores)

| Segredo | Onde fica | Quem usa |
|---|---|---|
| Senha do postgres | arquivo fora do repo (no PC: D:\dev\secrets\postgres-password.txt); na VPS: /etc/mu-forja/secrets/ com permissão 600 | OpenMU (DB_ADMIN_PW), site (DATABASE_URL) |
| SESSION_SECRET do site | .env.local do site (ignorado pelo git) | assinatura do cookie de sessão |
| PAYMENT_WEBHOOK_SECRET | .env.local do site | /api/webhooks/payments |
| Chave privada de assinatura do Launcher | fora do repo (no PC: D:\dev\secrets\muforja-patch-signing.key) | publish-patch.ps1 |
| Chave pública de assinatura | embutida no Launcher | verificação do manifesto |

Regras: nunca commitar .env, .key, .pem ou dumps; backups de segredos ficam fora do repositório; rotacionar se houver suspeita de vazamento.

## 7. Chave de assinatura do Launcher

- Gerar o par uma vez, guardar a privada offline e com backup seguro.
- Assinar o manifest.json a cada publicação (publish-patch.ps1 já faz isso).
- Se a chave privada vazar: gerar novo par, publicar novo Launcher com a nova chave pública e trocar a chave.
- A assinatura usada é ECDSA P-256 com SHA-256 (suportada nativamente pelo .NET do Launcher).

## 8. HTTPS para site, APIs e patches

- Hoje o Launcher baixa manifesto e arquivos por HTTP puro. A assinatura impede que um MITM troque arquivos, mas não impede leitura/bloqueio.
- Na VPS: colocar Caddy/Nginx com TLS na frente do site (443) e apontar o Launcher para https://.
- Ativar cookie Secure no site quando houver HTTPS.
- Painel admin continua só em localhost, acessado por túnel SSH: ssh -L 8080:127.0.0.1:80 usuario@vps.

## 9. Checklist antes de abrir a VPS

- [ ] Postgres em 127.0.0.1 e senha forte
- [ ] Painel admin em 127.0.0.1 e primeiro usuário admin criado
- [ ] Firewall aplicado (só 22, 80/443 e portas do jogo)
- [ ] HTTPS ativo para site/APIs/patches
- [ ] Segredos fora do git e com backup
- [ ] Gateway de pagamento real no lugar do PIX simulado
