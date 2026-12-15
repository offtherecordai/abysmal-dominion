#!/bin/sh
# Nakama container entrypoint: apply database migrations, then start the server with secrets from the environment.
set -e
DB="postgres:${POSTGRES_PASSWORD}@postgres:5432/nakama"
/nakama/nakama migrate up --database.address "$DB"
# App Store and Google Play receipt checks. Both stay off until their secrets are added (see server/README.md):
# APPLE_SHARED_SECRET in .env, and Google's service-account key file saved as server/secrets/google-play-key.json.
GOOGLE_KEY=/nakama/data/secrets/google-play-key.json
GOOGLE_EMAIL=""
GOOGLE_PEM=""
if [ -f "$GOOGLE_KEY" ]; then
  GOOGLE_EMAIL=$(sed -n 's/.*"client_email"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$GOOGLE_KEY" | head -n 1)
  GOOGLE_PEM=$(printf '%b' "$(sed -n 's/.*"private_key"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$GOOGLE_KEY" | head -n 1)")
fi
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
  --runtime.env "DEV_HELPERS_FOR_ALL=${DEV_HELPERS_FOR_ALL:-false}" \
  --iap.apple.shared_password "${APPLE_SHARED_SECRET:-}" \
  --iap.google.client_email "$GOOGLE_EMAIL" \
  --iap.google.private_key "$GOOGLE_PEM" \
  --runtime.env "OWNER_USER_IDS=${OWNER_USER_IDS:-}" \
  --runtime.env "CREATOR_USER_ID=${CREATOR_USER_ID:-}" \
  --runtime.env "AVATAR_MODERATION_URL=${AVATAR_MODERATION_URL:-}" \
  --runtime.env "STRIPE_SECRET_KEY=${STRIPE_SECRET_KEY:-}" \
  --runtime.env "SITE_URL=${SITE_URL:-}" \
  --runtime.env "FCM_SERVICE_ACCOUNT_B64=${FCM_SERVICE_ACCOUNT_B64:-}"
