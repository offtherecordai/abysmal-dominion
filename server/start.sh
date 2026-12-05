#!/bin/sh
# Nakama container entrypoint: apply database migrations, then start the server with secrets from the environment.
set -e
DB="postgres:${POSTGRES_PASSWORD}@postgres:5432/nakama"
/nakama/nakama migrate up --database.address "$DB"
exec /nakama/nakama --config /nakama/data/local.yml \
  --database.address "$DB" \
  --socket.server_key "$NAKAMA_SERVER_KEY" \
  --session.encryption_key "$NAKAMA_SESSION_KEY" \
  --session.refresh_encryption_key "$NAKAMA_REFRESH_KEY" \
  --runtime.http_key "$NAKAMA_HTTP_KEY" \
  --console.username "$NAKAMA_CONSOLE_USER" \
  --console.password "$NAKAMA_CONSOLE_PASSWORD" \
  --console.signing_key "$NAKAMA_CONSOLE_SIGNING_KEY" \
  --runtime.env "ALLOW_MOCK_PAYMENTS=$ALLOW_MOCK_PAYMENTS" \
  --runtime.env "ALLOW_DEV_RESET=$ALLOW_DEV_RESET" \
  --runtime.env "OWNER_USER_IDS=${OWNER_USER_IDS:-}"
