# Abysmal Dominion — Game Server

The game server is [Nakama](https://heroiclabs.com/nakama/) (free, open source) plus a PostgreSQL database,
run with Docker. It reuses the game's own rules from `src/core`, so the browser and the server can never disagree
about how the game works.

**What the server does**

| | |
|---|---|
| Accounts | Players are signed in automatically per device (no password screen). |
| Authoritative saves | The server owns every save. Clients send *actions* ("build the Obelisk"), never a save file, so editing the browser can't grant gems or troops. |
| Server clock | Timers, production and offline progress run on the server's clock — changing the device clock does nothing. |
| Input checks | Every action is validated (types, ranges, ownership). Cheats like negative troop counts are refused. |
| Real-money purchases | Delivered only after the server verifies the receipt (Apple / Google via Nakama). Receipts are single-use. |
| Leaderboards | Real global Power and Obelisk rankings across all players. |
| Raids on real players | Scout and raid other players within ±5 Obelisk levels. Defenders get a warning 1.5–5 min ahead and can raise a Ghost Veil: a raid already on its way then bounces harmlessly. A veiled attacker must send `shatter: true` to scout or raid, which breaks their own veil. The battle settles on the server when either player next connects, and both saves update in one atomic write. A lost defense lights a Thermal Breach on the defender's dome (30-minute hull burn); if the hull reaches 0 the dome is force-teleported, and raids that sailed before the jump find empty water. Covenant members can't raid each other, and each player can be hit at most 6 times a day. |
| Covenants | Found a Covenant (500 gems, 2–4 letter tag) or join an open one, up to 30 members. When the leader leaves, leadership passes on. |
| Chat | World and Covenant chat with a profanity filter, a rate limit (3 messages per 10 s), report and block buttons, and admin mutes. |
| Live events | `public/liveops.json` (event multipliers, mail, offer tuning) is applied on the server too. |
| Offline fallback | If the server is unreachable the game keeps running and sends queued actions when it's back. |

The game still works with no server at all (single-player, saved on the device) — that is the default build.

---

## Budget

| Item | Cost |
|---|---|
| Cloud machine, 2 vCPU / 4 GB RAM: **Hetzner CX23** (≈ €6/month incl. IPv4) or **DigitalOcean Basic Droplet 4 GB** ($24/month) | **$7–24 / month** |
| Domain name (needed for HTTPS) | about **$10–20 / year** |
| Nakama, PostgreSQL, Caddy, Docker | free |
| Backups (stored on the same machine; optional off-site copy) | free – $1 / month |

That's comfortably under a $50/month ceiling. Upgrade to an 8 GB machine (Hetzner **CX33**, ≈ €9/month) once you have a few
thousand daily players.

---

## Part 1 — Try it on your own computer (free)

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and Node.js 20+.

```bash
npm install
./server/setup-env.sh --testing     # creates server/.env with random secrets; --testing enables fake payments
npm run server:up                   # builds the server module and starts PostgreSQL + Nakama
npm run server:smoke                # 14 automatic checks against the running server
node server/scripts/smoke-social.mjs   # 24 multiplayer checks (raids, Covenants, chat)
npm run dev                         # then open http://localhost:5173/?server=/
```

The top bar shows **● Online** when the game is talking to the server. Open the same address in a private window to
get a second player and watch both appear on the Covenant & Ranks leaderboard.

Admin console: http://127.0.0.1:7351 (user `dominion-admin`, password printed by `setup-env.sh`, also in `server/.env`).

Stop everything with `npm run server:down`.

---

## Part 2 — Put it on the internet (step by step)

### 1. Rent a machine
1. Create an account with a cloud provider (Hetzner, DigitalOcean, Vultr, Linode… all work).
2. Create a server: **Ubuntu 24.04**, **2 vCPU / 4 GB RAM** (Hetzner: type **CX23**; if it shows as unavailable, pick **CX33**.
   DigitalOcean: **Basic Droplet, Regular, 4 GB / 2 CPUs**). Pick the region nearest your players. This game sends only a few small
   requests a minute, so a European location is fine even for US players.
3. Add your SSH key when asked (the provider shows how). Note the server's **IP address**.

### 2. Point a domain at it
1. Buy a domain (any registrar), or use one you own.
2. In its DNS settings add an **A record**: name `play` (or `@`), value = the server's IP address.
3. Your game address will be `https://play.yourdomain.com`.

### 3. Install Docker and the game
Connect with `ssh root@YOUR_IP`, then:

```bash
# Firewall: only SSH and web traffic
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# Docker + Node.js
curl -fsSL https://get.docker.com | sh
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs git

# The game
git clone https://github.com/offtherecordai/abysmal-dominion.git
cd abysmal-dominion
npm ci
./server/setup-env.sh --domain play.yourdomain.com      # production: fake payments OFF
npm run build:online                                     # builds the game in online mode
npm run server:build
docker compose -f server/docker-compose.yml --profile prod up -d
```

Caddy gets an HTTPS certificate automatically (give it a minute). Open `https://play.yourdomain.com` — you
should see **● Online**. Check it from your own computer with:

```bash
node server/scripts/smoke.mjs https://play.yourdomain.com YOUR_SERVER_KEY   # key is in server/.env
```

(The fake-purchase check reports "refused" on a production server — that's correct.)

### 4. Nightly backups
```bash
crontab -e
# add this line:
0 4 * * * /root/abysmal-dominion/server/backup.sh >> /root/backup.log 2>&1
```
Backups land in `server/backups/` (14 kept). For safety, copy them off the machine now and then
(`scp root@YOUR_IP:abysmal-dominion/server/backups/* .`) or enable your provider's snapshot feature (~20% of the server price).

### 5. Updating the game later
```bash
cd ~/abysmal-dominion && git pull && npm ci
npm run build:online && npm run server:build
docker compose -f server/docker-compose.yml --profile prod up -d
docker compose -f server/docker-compose.yml restart nakama
```

### Admin console in production
The console is not exposed to the internet. Open a tunnel from your computer, then browse to http://localhost:7351:
```bash
ssh -L 7351:localhost:7351 root@YOUR_IP
```

---

## Real-money payments

The server verifies receipts with Nakama's built-in Apple and Google validation. To turn it on:

1. Create the in-app products in App Store Connect / Google Play Console. Product IDs must match the store SKU ids in
   `src/monetization/catalog.ts` (e.g. `builder_drone`); contextual pop-up offers use price-tier products named
   `ad_offer_0_99`, `ad_offer_4_99`, … (`storeProductId()` in `server/src/game.ts`).
2. Add the store credentials to Nakama's config (`iap.apple.shared_password`, `iap.google.client_email`,
   `iap.google.private_key`) — see Nakama's *In-app Purchase Validation* docs.
3. Replace `MockPaymentProvider` in the client with a StoreKit / Play Billing adapter that returns the receipt
   (the game already sends it to `ad_purchase` with provider `apple` or `google`).

Until then, keep `ALLOW_MOCK_PAYMENTS=false` on any public server so nobody can "buy" things for free.

---

## How it fits together

```
Browser ──HTTPS──► Caddy ─┬─► /            the game files (dist/)
                          └─► /v2/*        Nakama ──► PostgreSQL
                                             │
                                             └─ server/build/index.js  (built from server/src + src/core)
```

| File | Purpose |
|---|---|
| `server/src/main.ts` | Nakama entry point; registers the RPCs. |
| `server/src/game.ts` | Load/save (multi-player atomic writes), raid settlement, commands, purchases, leaderboards. |
| `server/src/social.ts` | Real-player raids, Covenants, chat, moderation, testing helpers. |
| `src/core/realpvp.ts`, `src/core/moderation.ts` | Shared raid rules and text filters. |
| `src/core/commands.ts` | The shared action table with input validation (used by client *and* server). |
| `src/net/server.ts`, `src/net/sync.ts` | Client side: sign-in, RPC calls, optimistic updates, offline queue. |
| `server/docker-compose.yml`, `start.sh`, `local.yml`, `Caddyfile` | Running it. |
| `server/setup-env.sh`, `backup.sh`, `scripts/smoke.mjs` | Setup, backups, end-to-end check. |

**RPCs:** `ad_load`, `ad_act` (≤40 commands per call), `ad_purchase`, `ad_leaderboard`, `ad_targets`, `ad_scout`, `ad_raid`,
`ad_alliances`, `ad_alliance_create`, `ad_alliance_join`, `ad_alliance_leave`, `ad_chat_list`, `ad_chat_send`, `ad_chat_report`;
testing only: `ad_reset`, `ad_dev`.

## Moderating chat

Open the admin console (see above), then go to **Storage**:
- **Reports** are stored in collection `reports`, one object per report, with the reporter, the offender's user id and the message text.
- **To mute a player**, create an object in collection `moderation`. Use the player's user id as the key and the owner
  `00000000-0000-0000-0000-000000000000`, with value `{"mutedUntil": 1767225600000}` (a time in milliseconds, e.g. from
  https://currentmillis.com). Delete the object to unmute.
- **To ban someone entirely**, use **Accounts → Ban** in the console.

**Not done yet** (next steps once players arrive): live Covenant help and rallies between real members (still simulated),
push notifications from the server, and account linking (email/Apple/Google sign-in so players keep progress across devices).

## Owner tools

Set `OWNER_USER_IDS` (Nakama user ids separated by semicolons) in the server environment (`start.sh` and
`docker-compose.yml` pass it through). The server marks those accounts `isDeveloperOwner` on every request and clears
the flag for everyone else, so the `enforcer` grant command works only for them whatever a client sends.
