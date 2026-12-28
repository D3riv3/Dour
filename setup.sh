#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -e .env ]]; then echo 'Existing .env preserved.'; exit 1; fi
read -rp 'Domain (e.g. books.example.org): ' domain
[[ "$domain" =~ ^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$ ]] || exit 1
umask 077
pw=$(openssl rand -hex 20)
set -C
printf 'DOMAIN=%s\nADMIN_PASSWORD=%s\nTELEGRAM_BOT_TOKEN=\nTELEGRAM_CHAT_ID=\nDEMO_BOOKS=false\n' "$domain" "$pw" > .env
echo 'Admin password stored in .env. View privately with: grep ^ADMIN_PASSWORD= .env'
