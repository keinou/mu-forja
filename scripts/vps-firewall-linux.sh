#!/usr/bin/env bash
# MU FORJA - firewall da VPS (ufw). Não executar no PC de desenvolvimento.
set -euo pipefail

ufw default deny incoming
ufw default allow outgoing

ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP (redirect/ACME do reverse proxy)'
ufw allow 443/tcp comment 'HTTPS site/APIs/patches'

ufw allow 44405/tcp comment 'Connect server web'
ufw allow 44406/tcp comment 'Connect server MuMain'
ufw allow 45901:45906/tcp comment 'Game servers'
ufw allow 45980/tcp comment 'Chat server'

# Mantidos locais (não liberar): painel admin do OpenMU, site 3001, proxy 3000,
# presence 3002, Vite 5173, Postgres 5432.

ufw --force enable
ufw status verbose
