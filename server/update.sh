#!/bin/sh
# Update the live game from this checkout: build the game, the server module and the Discord bot with the server's
# own key, copy them over the running install, and restart only what changed.
#   cd /opt/new && git pull && sh server/update.sh
set -e
cd "$(dirname "$0")/.."
LIVE="${LIVE:-/opt/abysmal-dominion}"
NAKAMA="${NAKAMA_CONTAINER:-server-nakama-1}"
BOT="${BOT_CONTAINER:-server-discord-bot-1}"
# Read the one value needed; the file is written for docker compose and is not always valid shell.
NAKAMA_SERVER_KEY=$(sed -n 's/^NAKAMA_SERVER_KEY=//p' "$LIVE/server/.env" | head -n 1 | tr -d '"\r ')
if [ -z "$NAKAMA_SERVER_KEY" ]; then echo "No NAKAMA_SERVER_KEY in $LIVE/server/.env - nothing was changed."; exit 1; fi
npm ci
VITE_SERVER_URL=/ VITE_SERVER_KEY="$NAKAMA_SERVER_KEY" npx vite build
node server/build.mjs
node server/discord-bot/build.mjs
cp -r dist/. "$LIVE/dist/"
mkdir -p "$LIVE/server/secrets" "$LIVE/server/bot-data" "$LIVE/server/discord-bot/build"

RESTART=no
RECREATE=no
BOT_NEW=no
if ! cmp -s server/build/index.js "$LIVE/server/build/index.js"; then
  cp server/build/index.js "$LIVE/server/build/"
  RESTART=yes
fi
if ! cmp -s server/discord-bot/build/bot.mjs "$LIVE/server/discord-bot/build/bot.mjs"; then
  cp server/discord-bot/build/bot.mjs "$LIVE/server/discord-bot/build/"
  BOT_NEW=yes
fi
# The server's start script and container settings: the old copy is kept as .bak.
for f in start.sh docker-compose.yml; do
  if ! cmp -s "server/$f" "$LIVE/server/$f"; then
    [ -f "$LIVE/server/$f" ] && cp "$LIVE/server/$f" "$LIVE/server/$f.bak"
    cp "server/$f" "$LIVE/server/$f"
    if [ "$f" = docker-compose.yml ]; then RECREATE=yes; else RESTART=yes; fi
  fi
done

if [ "$RECREATE" = yes ]; then
  echo "Server settings changed: recreating the containers that changed."
  (cd "$LIVE/server" && docker compose --profile prod up -d)
fi
# up -d leaves a container alone when only a mounted file changed.
if [ "$RESTART" = yes ]; then docker restart "$NAKAMA"; fi
if [ "$BOT_NEW" = yes ] && docker ps -a --format '{{.Names}}' | grep -qx "$BOT"; then docker restart "$BOT"; fi
if [ "$RESTART" = no ] && [ "$RECREATE" = no ]; then echo "Game server code unchanged: no restart needed."; fi
echo "UPDATE COMPLETE"
