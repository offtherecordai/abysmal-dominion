#!/bin/sh
# Update the live game from this checkout: build the game and the server module with the server's own key,
# copy them over the running install, and restart the game server only when its code changed.
#   cd /opt/new && git pull && sh server/update.sh
set -e
cd "$(dirname "$0")/.."
LIVE="${LIVE:-/opt/abysmal-dominion}"
. "$LIVE/server/.env"
if [ -z "$NAKAMA_SERVER_KEY" ]; then echo "No NAKAMA_SERVER_KEY in $LIVE/server/.env - nothing was changed."; exit 1; fi
npm ci
VITE_SERVER_URL=/ VITE_SERVER_KEY="$NAKAMA_SERVER_KEY" npx vite build
node server/build.mjs
cp -r dist/. "$LIVE/dist/"
if cmp -s server/build/index.js "$LIVE/server/build/index.js"; then
  echo "Server code unchanged: no restart needed."
else
  cp server/build/index.js "$LIVE/server/build/"
  docker restart "${NAKAMA_CONTAINER:-server-nakama-1}"
fi
echo "UPDATE COMPLETE"
