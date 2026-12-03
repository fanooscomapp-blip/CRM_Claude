#!/usr/bin/env bash
# One-time setup on a Linux server (Ubuntu). Run as root (sudo -i first):
#   bash <(curl -fsSL https://raw.githubusercontent.com/fanooscomapp-blip/CRM_claude/main/deploy/server-setup.sh)
set -euo pipefail
REPO_URL="${REPO_URL:-https://github.com/fanooscomapp-blip/CRM_claude.git}"
APP_DIR="${APP_DIR:-/opt/sales-crm}"

command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
docker compose version >/dev/null 2>&1 || apt-get install -y docker-compose-plugin
command -v git >/dev/null || apt-get install -y git

[ -d "$APP_DIR" ] || git clone "$REPO_URL" "$APP_DIR"
cd "$APP_DIR"
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 16)|" .env
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env
  sed -i "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$(openssl rand -hex 32)|" .env
  chmod 600 .env
  read -rp "Domain for the CRM (e.g. crm.example.com): " DOMAIN
  sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" .env
  # If another app's proxy already owns ports 80/443, do not start a second one: join the shared
  # "edge" network instead, so that proxy can forward the CRM domain to crm-app:4100.
  if ss -ltn 2>/dev/null | grep -qE ':(80|443)\s'; then
    docker network inspect edge >/dev/null 2>&1 || docker network create edge >/dev/null
    echo "COMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml" >> .env
    echo "Ports 80/443 are in use: the existing reverse proxy must forward $DOMAIN to crm-app:4100 (network: edge)."
  else
    echo "COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml" >> .env
  fi
fi
docker compose up -d --build
echo "Done. Open the site and choose 'تسجيل شركة جديدة' to create the first company."
