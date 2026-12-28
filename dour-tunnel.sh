#!/usr/bin/env bash
# Save beside Dour's Dockerfile. Usage: bash dour-tunnel.sh quick
# Or: bash dour-tunnel.sh named books.example.com (cloudflared on Ubuntu host)
set -euo pipefail
cd "$(dirname "$0")"
[[ -f Dockerfile && -f server.mjs && -f compose.yaml ]] || { echo 'Put this script inside the extracted Dour directory.'; exit 1; }
mode=${1:-quick}
dc=(sudo docker compose -p dour -f compose.tunnel.yaml)
if [[ $mode == stop ]]; then "${dc[@]}" stop; exit; fi
if [[ $mode == named ]]; then
  domain=${2:-}
  [[ $domain =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]] || { echo 'Enter only a hostname, e.g. bash dour-tunnel.sh named books.example.org'; exit 1; }
  domain=${domain,,}
elif [[ $mode != quick ]]; then echo 'Usage: bash dour-tunnel.sh quick | named HOSTNAME | stop'; exit 1; fi
sudo docker compose version
if [[ -n $(sudo docker ps -q --filter label=com.docker.compose.project=dour --filter label=com.docker.compose.service=web) ]]; then
 echo 'The original Caddy service is running. Stop it first with sudo docker compose stop web if you want to switch.'; exit 1
fi
umask 077
if [[ ! -e .env ]]; then
  pw=$(openssl rand -hex 20)
  printf 'ADMIN_PASSWORD=%s\nTELEGRAM_BOT_TOKEN=\nTELEGRAM_CHAT_ID=\nDEMO_BOOKS=false\n' "$pw" >.env
fi
chmod 600 .env
grep -Eq '^ADMIN_PASSWORD=.{16,}$' .env || { echo 'Set a strong ADMIN_PASSWORD in .env (16+ characters).'; exit 1; }
cat >compose.tunnel.yaml <<'YAML'
name: dour
services:
  app:
    build: .
    restart: unless-stopped
    environment:
      PUBLIC_URL: https://${DOMAIN:-unconfigured.invalid}
      ADMIN_PASSWORD: ${ADMIN_PASSWORD:?Missing password}
      TELEGRAM_BOT_TOKEN: ${TELEGRAM_BOT_TOKEN:-}
      TELEGRAM_CHAT_ID: ${TELEGRAM_CHAT_ID:-}
      DEMO_BOOKS: ${DEMO_BOOKS:-false}
      TRUST_PROXY: "0"
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - library:/data
    healthcheck:
      test: ["CMD","node","-e","fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 5s
      retries: 10
  quick:
    image: cloudflare/cloudflared:latest
    command: ["tunnel","--no-autoupdate","--url","http://app:3000"]
    restart: "no"
volumes:
  library:
YAML
unset DOMAIN
"${dc[@]}" build app
if [[ $mode == quick ]]; then
  "${dc[@]}" up -d --no-deps quick
  id=$("${dc[@]}" ps -q quick)
  [[ -n $id ]] || { "${dc[@]}" logs quick; exit 1; }
  domain=''
  for i in {1..60}; do
    domain=$(sudo docker logs "$id" 2>&1 | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1 | cut -d/ -f3 || true)
    [[ -n $domain ]] && break
    sleep 1
  done
  [[ -n $domain ]] || { "${dc[@]}" logs --tail=30 quick; exit 1; }
else
  "${dc[@]}" stop quick
fi
if grep -q '^DOMAIN=' .env; then
  sed -i "s/^DOMAIN=.*/DOMAIN=$domain/" .env
else
  printf '\nDOMAIN=%s\n' "$domain" >>.env
fi
"${dc[@]}" up -d --no-deps --wait app
printf '\nDour: https://%s\nAdmin: https://%s/admin\n' "$domain" "$domain"
echo 'View your password privately: grep "^ADMIN_PASSWORD=" .env'
if [[ $mode == quick ]]; then
  echo 'Temporary public test URL. Rerun after tunnel restarts. Stop with bash dour-tunnel.sh stop'
else
  echo 'Set your Ubuntu host cloudflared published route to http://127.0.0.1:3000'
fi
