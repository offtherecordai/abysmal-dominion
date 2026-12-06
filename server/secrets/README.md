# Server secrets

Files here are mounted read-only into the game server and are never committed (see `../.gitignore`).

- `google-play-key.json`: the Google Cloud service-account key that lets the server check Google Play receipts.
  Without it, Google Play purchases are refused. How to make one: `docs/native-apps.md`, section "Server keys".

After adding or changing a file here, restart the game server: `docker restart server-nakama-1`.
