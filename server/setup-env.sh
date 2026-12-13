#!/bin/sh
# Create server/.env with fresh random secrets. Safe to re-run: it never overwrites an existing .env.
#   ./setup-env.sh                    -> production defaults (test switches off)
#   ./setup-env.sh --testing          -> also allow mock payments and account reset (local testing only)
#   ./setup-env.sh --domain play.example.com
set -e
cd "$(dirname "$0")"
if [ -f .env ]; then echo ".env already exists — leaving it alone."; exit 0; fi
TESTING=false
DOMAIN=play.example.com
while [ $# -gt 0 ]; do
  case "$1" in
    --testing) TESTING=true ;;
    --domain) DOMAIN="$2"; shift ;;
  esac
  shift
done
rand() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
cat > .env <<EOF
POSTGRES_PASSWORD=$(rand)
NAKAMA_SERVER_KEY=$(rand)
NAKAMA_SESSION_KEY=$(rand)
NAKAMA_REFRESH_KEY=$(rand)
NAKAMA_HTTP_KEY=$(rand)
NAKAMA_CONSOLE_USER=dominion-admin
NAKAMA_CONSOLE_PASSWORD=$(rand)
NAKAMA_CONSOLE_SIGNING_KEY=$(rand)
ALLOW_MOCK_PAYMENTS=$TESTING
ALLOW_DEV_RESET=$TESTING
# Testing servers only: every account may use the testing helpers (production: only OWNER_USER_IDS).
DEV_HELPERS_FOR_ALL=$TESTING
DOMAIN=$DOMAIN
APPLE_SHARED_SECRET=
EOF
chmod 600 .env
echo "Wrote server/.env (keep it private)."
echo "Admin console password: $(grep NAKAMA_CONSOLE_PASSWORD .env | cut -d= -f2)"
echo "Game server key (put in VITE_SERVER_KEY when building the game): $(grep NAKAMA_SERVER_KEY .env | cut -d= -f2)"
