# Abysmal Dominion

A 4X / SLG strategy game set on a sunken abyssal trench floor. At its centre is the brass-and-sandstone
**Abyssal Relic Obelisk** thermal reactor, ringed by pressurised glass-and-brass habitat domes, submersible
docks and ancient carved stone ruins.

This is a standalone project. It shares no code or history with any other repository.

![Dominion: tier-5 dome during an Abyssal Surge](docs/readme/dominion.png)

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173  (?fresh = new game, ?speed=60 = fast clock, ?dev = dev tools)
npm test             # 66 unit tests: pacing, dome tiers, thermal, gacha, offers, store, quests, PvP, live-ops, combat, chroma key
npm run build        # typecheck + production bundle → dist/ (no dev tools)
npm run build:qa     # same, with dev tools → dist-qa/ (open with ?dev)
npm run sprites:check # CI gate: re-key sprites to a scratch dir, fail on magenta residue
npm run sprites      # re-key assets/raw/*.png (#FF00FF) → public/sprites/*.png
```

Dev tools (clock ×1 / ×60 / ×600 / +1h, `?speed=`, console handle `ad`) exist only in `npm run dev` and in QA builds from `npm run build:qa` (open with `?dev`). Production builds (`npm run build`) contain none of them.

## The expanding dome (`src/data/dome.ts`, `src/ui/dome.ts`)

The settlement lives inside a pressurised glass-and-brass dome. It grows and changes architecture at each Obelisk tier. Each tier unlocks new inner plots and a larger 2.5D projection.

| Tier | Obelisk | Dome | Unlocks |
|---|---|---|---|
| 1 | Lv 1–5 | **Salvage Bathysphere**: riveted iron, patched glass, amber lamps | Obelisk, Furnace, Habitat, Barracks + 4 open plots |
| 2 | Lv 6–10 | **Pressurized Brass Habitat**: ribbed frame, twin airlocks, lantern ring | Research Archive, Relic Beacon, Vault + 3 plots |
| 3 | Lv 11–15 | **Sunken Vault Sanctuary**: temple ruins, stone walkways, submersible berth | Ancient Temple Arch, Brass Submersible Dock, Alliance Hall + 3 plots |
| 4 | Lv 16–20 | **Orichalcum Spire Citadel**: concentric geodesic domes, mirror arrays | Thermal Mirror Array + 3 plots |
| 5 | Lv 21–30+ | **Sovereign Abyssal Metropolis**: golden palace dome with spires | 4 plots, prestige look on the world map |

- **Next Dome Tier Preview:** a button on the Obelisk panel (and above the scene) opens a side-by-side now/next render. It lists the new features, the newly unlocked plots and buildings, and how many levels to go.
- **Dome Skins** recolour the dome in the base view *and* on your world-map tile. They are sold in the Store's **Dome Skins** tab (Leviathan Bone $9.99, Abyssal Ember $14.99) or earned on the Relic Pass premium track (Obelisk Eclipse at Lv 15, Sovereign Pearl Crown at Lv 30).

![Dome tiers 1–5 plus a pass skin](docs/readme/dome-tiers.png)

## Progression & retention loops

| Loop | Where | Summary |
|---|---|---|
| **First-session curve** | `core/economy.ts` `obeliskSeconds` | Obelisk timers run 10s → 1m → 5m → 15m → 1h, then ×1.32 a level to Lv 15 and ×1.22 after. The 5-step tutorial (upgrade, claim, train, expedition, recruit) finishes in under 10 minutes. |
| **Bottlenecks** | `data/buildings.ts`, `core/actions.ts` | The Magma Core needs the Magma Furnace at L−1. Orichalcum enters costs from Lv 6. Costs step up ×1.62 a level after Lv 8. |
| **Locked mobile viewport** | `main.ts` `render()`, `ui/views.ts` chrome, `ui/styles.css` | `#app` is a 100dvh flex column with `overflow: hidden`, so the page never scrolls. It stacks a single-row resource bar (Power, Crystals, GAS/OBS/ORI/RAT, Searchlight Charge, Settings), the screen (`flex: 1; min-height: 0`) and a fixed 6-tab dock (Dominion, Heroes, Trench Map, Quests, Covenant, Events). A floating Quest Tracker pill shows the tutorial step or the next chapter quest, and the MOTD folds into its 📣 button. Surges, raids and offers are compact chips on the right edge. A "Queues (n/m)" tab on the left of Dominion and the Trench Map slides out the builder/research/training/march drawer. Dominion is a pannable full-screen city with building pins and a bottom sheet. Barracks, Archive, Expedition, Raids and the Store open from its side buttons. List screens pin their header, and only the body scrolls. |
| **Thermal survival** | `core/economy.ts` `thermal()` | The Obelisk and Furnaces make heat and burn Vent-Gas. Each tier raises cold/pressure demand. Every 6h an Abyssal Surge / Cold Current arrives (20-minute warning) and multiplies demand. A heat deficit wears down dome integrity, and integrity below 70% throttles production. Running out of gas cuts heat to 25%. |
| **Searchlight Charge** | `core/economy.ts`, `core/actions.ts`, `ui/seamap.ts` | A stamina-style pool: 120 Charge (+2 per Obelisk level), +1 every 5 minutes, with a live "+1 in m:ss · Full in Xh Ym" countdown. Fixed costs, no drain: **Scan** 10 (aimable beam for 18s), **SWEEP** 20 (360° pulse ring). The ＋ Recharge modal uses Small Battery Cells (+30) and Heavy Battery Packs (+100), which may go past the cap, offers an Instant Crystal Refill (+100; 60 → 800 Crystals, rising with each refill, 10 per UTC day) and links to Battery Supply Packs. |
| **Darkness & detection** | `ui/seamap.ts` | Targets in the dark are fully hidden. They show inside the Scan beam, or for ~4s after a SWEEP pulse (560 units) reaches them, marked only by a subtle cyan target ring with a compact level/name badge under it (also shown on tap). There are no callouts. The HUD radar keeps the sonar log of contacts you have found. |
| **Sonar Radar (Intel)** | `core/intel.ts`, `ui/views.ts`, `ui/seamap.ts` | Whiteout-style Lighthouse missions. Open it from the radar widget on the Trench Map or the SONAR RADAR button (cyan badge = new contacts or rewards waiting). 5 Sonar Contacts every 6 hours (6 from Radar Lv 5), with a live countdown; force a fresh batch with a Sonar Beacon or Crystals (100 → 400, 5 per UTC day). Leviathan Hunts (skill manuals, Orichalcum, Essence Stones), Distress Beacons (no battle: Hero Shards, crew recruits, speed-ups), Abyssal Salvage (no battle: Crystals, Battery Cells, resources) and Mythic Trench Kraken Sightings (Covenant Rally with 4 allies). Locate pans the map to the contact and lights its cyan target ring; it costs no Searchlight Charge and no stamina. Rarity: Standard Ping, Deep Echo, Abyssal Anomaly, Trench Signature. Claimed dispatches raise the Radar Array from Lv 1 to Lv 20 (+1 Sonar Beacon per level), which brings more, rarer and richer contacts. |
| **Relic Gear** | `data/heroes.ts`, `core/heroes.ts` | Helm (Lethality, Attack), Harpoon (Attack, Piercing), Exosuit (Health, Pressure Armor) and Rebreather (Defense, Expedition Capacity). Enhancement goes from +1 to +100 with Orichalcum; the frame tiers are Standard Alloy, Reinforced Cobalt (+25), Deep-Sea Orichalcum (+50) and Abyssal Mythic (+75), glowing brighter every 10 levels. Mastery runs from 1★ to 5★ with Essence Stones (dropped by Leviathans and Trench Krakens), each star adding +20% to the piece's stats. |
| **Stamina** | `core/economy.ts` | 120 cap (+VIP), 1 per 3 minutes, so it fills in about 6h. That brings players back 3–4×/day. Spent on Leviathans, Trench Kraken rallies and bounties. |
| **Red dots** | `core/progress.ts` `badges()` | Every tab shows a count for claimable quests, milestones, login, free chests, key pulls, ascensions, card claims and arena attempts. |
| **Quests** | `data/content.ts` | 10 story chapters, each with lore and a chapter chest. A narrated intro on first launch. 7 daily quests feeding a 5-step activity track, and a 7-day login streak that resets after a missed day. Free supply drop every 4h. |
| **Events** | `data/content.ts` `SERVER_EVENTS` | Trench Kill Event, Alliance Mobilization and Sanctum Throne Clash rotate with tiered point rewards. 8h and 24h bounty boards rotate on their windows. |
| **Expedition** | `core/actions.ts` | Endless multi-stage Trench Expedition with a boss every 5 stages and first-clear rewards. Idle loot accrues from the deepest stage (12h cap; VIP 4 auto-collects). |
| **World map** | `core/world.ts`, `core/tick.ts` | Leviathan hunts, Trench Kraken rallies (4 simulated allies join, loot is shared), vent/ruin capture and the Sanctum. |
| **Heroes** | `data/heroes.ts`, `core/heroes.ts` | 9 heroes (3 Rare, 3 Epic, 3 Mythic). Silver and Gold Relic Keys with published odds and pity (Epic every 10 silver pulls, Mythic by 30 gold pulls). 5★ shard ascension, two skills each (manuals), 4 Relic Gear slots (see Relic Gear). |
| **PvP raids** | `core/pvp.ts` | Scout rival commanders (10 nearest by Obelisk level), raid for 50% of their lootable stock, limited by carry capacity. Targets refill over 6h. Incoming raids give a 15-minute warning and fight your home garrison, with the Habitat adding a wall bonus. Losing costs 25% of resources above the Vault-protected amount and raises a 30-minute emergency shield. New players get 3 days of peace, which ends when they attack. Crystal and paid dome shields. Random or targeted relocation. Casualties beyond the infirmary cap die. |
| **Social** | `core/social.ts`, `core/actions.ts` | Global Power / Obelisk Level / Arena leaderboards against 40 simulated rivals, with the gap to the next rank shown. Arena runs 5 attempts a day. Alliance Help cuts timers by max(1 min, 1%) per help. |

Also: 21 research topics across three branches (archive levels up to 7), and troop tiers T1–T6.

![Quests with red dots](docs/readme/quests.png)

![PvP raids, story intro and settings](docs/readme/pvp.png)

## Platform (`src/platform/`)

- **PWA (`public/manifest.webmanifest`, `public/sw.js`):** installable to the home screen and works offline. The service worker registers only in production builds.
- **Notifications (`notify.ts`):** opt-in local reminders for builds, research, training, full stamina, surge warnings, free chests and incoming raids. They fire while the game or the installed app is alive. Server push needs the backend (issue #2), and `upcoming()` already builds its payload.
- **Audio (`audio.ts`):** all sound effects and the ambient "abyss drone" are synthesized with WebAudio, so the game ships no audio files. Sound effects and music toggle separately.
- **Live-ops (`liveops.ts`, `public/liveops.json`):** fetched at startup with no caching, then validated and clamped before use. It controls:
  - offer value targets, and pop-up caps (it can only tighten them)
  - per-event point multipliers, such as double-points weekends
  - a message-of-the-day banner
  - compensation mail, which can carry only low-risk grants: Crystals, resources, keys, stamina, speed-ups and shields
- **i18n (`i18n.ts`):** string table with English, Spanish, Portuguese and German for the UI chrome, chosen automatically from the browser language. Most panel text is still English; move strings into the table to localize the rest.
- **Settings (⚙ in the top bar):** sound, music, notifications, language and install. Animations are turned off under `prefers-reduced-motion`.

## Game server (`server/`)

Optional online mode backed by a [Nakama](https://heroiclabs.com/nakama/) server (free, open source) and PostgreSQL in Docker. It runs on a ~$7–10/month cloud machine. **Setup guide: [server/README.md](server/README.md).**

- **Server-authoritative:** the server owns every save and runs the same rules as the client (`src/core/commands.ts`). Clients send actions, never save files, and the server clock drives all timers.
- **Validated input:** every action's arguments are type- and range-checked, so tampered requests are refused.
- **Receipt-verified purchases:** real-money purchases are checked through Nakama's Apple/Google validation. Receipts are single-use.
- **Real leaderboards:** global Power and Obelisk rankings across all players.
- **Multiplayer:** scout and raid real players (the defender is warned ahead), found or join alliances, and chat in world and alliance channels. Chat has a profanity filter, rate limits, report and block buttons, and admin mutes.
- **Offline fallback:** actions apply instantly and queue while the server is unreachable. Recruits and battles wait for the server's result.

```bash
./server/setup-env.sh --testing && npm run server:up && npm run server:smoke
npm run dev   # open http://localhost:5173/?server=/
```

Without a server configured, the game stays single-player and saves on the device.

## CI

`.github/workflows/ci.yml` runs on every push and pull request. It typechecks and builds the game, runs the unit tests, the sprite magenta gate and the no-dev-tools bundle check, then builds the server module, starts real Nakama + PostgreSQL in Docker and runs the end-to-end and multiplayer smoke tests.

## Monetization architecture (`src/monetization/`)

- **`catalog.ts`** has typed SKUs, each with a price (real money, Crystals or free), `Grant`s, limits and optional requirements (VIP level, tutorial done). Headline SKUs:
  - **$0.99 First Top-Up:** Mythic hero Korrath "Trench-Eye" Vane + Mythic Relic Harpoon. Unlocks once the tutorial is done and pops automatically at that moment.
  - **Permanent Builder Drone (second build queue):** $4.99 ($2.99 intro offer when the builder is busy), or a Crystal rental.
  - **Supply Cards:** $4.99 Basic and $9.99 Elite. Daily Crystals, stamina and speed-ups, claimed each day.
  - **$19.99 Season Relic Pass:** 30 levels, free and premium tracks, two exclusive dome skins.
  - **Also:** key packs, hero shard chests, speed-ups, stamina, Crystal packs from $0.99 to $99.99, and the skins.
- **`vip.ts`**: VIP 1–12. Permanent build/research/train/production/attack buffs, free-finish window, extra march queues, stamina cap, auto-gather from VIP 5, idle auto-collect from VIP 4. VIP packs: free daily, $0.99 daily, $4.99 weekly (VIP 3), $99.99 Sovereign (VIP 8). 100 VIP points per USD.
- **`offers.ts`**: context-triggered pop-ups. They fire on a resource shortfall, a busy builder, a timer of 2h or more, a lost battle, empty stamina, tutorial completion or a new Obelisk tier.
  - **Price ladder:** $0.99 → $4.99 → $19.99 → $49.99 → $99.99. Non-payers start at $0.99, and payers are offered the rung above their largest purchase.
  - **Contents:** each offer is built to a value target and labelled with its computed value ("600% VALUE!"). The badge is capped at 1000%.
- **`valuation.ts`**: value badges are computed from Crystal-equivalent contents, never hand-typed.
- **`compliance.ts`**:
  - published odds (an odds modal is on every random item)
  - paid random items hidden for BE/NL
  - pop-ups capped at 6/day with a 10-minute global cooldown
  - optional spend cap for minors
- **`payments.ts` / `store.ts`**: `PaymentProvider` and `ReceiptValidator` boundary with a mock provider. `StoreService` covers limits, receipts, grants, VIP points and analytics events.

![Monetization surfaces](docs/readme/monetization.png)

## Asset pipeline: magenta chroma key

Art is delivered as PNGs on a **pure `#FF00FF`** background in `assets/raw/`. `npm run sprites` runs
`tools/chroma-key.mjs`, which writes transparent, trimmed sprites to `public/sprites/` and a stats report to
`docs/sprite-report.json`.

```bash
node tools/chroma-key.mjs <file|dir> <outdir> [--tolerance 10] [--opaque 235] [--crisp] [--trim] [--pad 2] [--key #FF00FF] [--allow-tint]
```

- **Unmixes the magenta instead of matching it.** A plain colour match leaves a magenta fringe. This tool estimates how much magenta is blended into each pixel (alpha from both colour-to-alpha and magenta-spill), then removes it. Anti-aliased edges, soft shadows and translucent glass come out at partial alpha in their true colour.
- **`--crisp`** gives hard 0/255 alpha for pixel art.
- **CI gate:** the tool exits non-zero if any sprite still has visible pure-magenta pixels or a strong magenta tint.
- **Art guideline:** keep the palette away from magenta and purple. Those colours are read as partly see-through (the tint check flags them). The estimator also makes translucent *cyan* glass a little more opaque and lavender than drawn. Opaque glass highlights avoid this.
- The current sprites are **placeholders** generated by `tools/generate-placeholder-sprites.mjs` (SVG → Chromium → PNG on magenta). The four hero base sprites have drop-in slots: `obelisk.png` (Abyssal Relic Obelisk), `dome.png` (Pressurized Dome), `subdock.png` (Brass Submersible Dock) and `temple_arch.png` (Ancient Temple Arch). Put the final #FF00FF art in `assets/raw/` under those names and run `npm run sprites`. Don't rerun `sprites:placeholder` after that, because it overwrites them.

![Chroma key before/after](docs/readme/chroma-key.png)

## Layout

- `src/data/`: static game definitions (buildings, dome tiers/plots/skins, heroes, content, research). Balance lives here.
- `src/core/`: simulation (state, economy, actions, progress, social, PvP, grants, tick, combat, heroes, world, save).
- `src/monetization/`: catalog, offers, valuation, compliance, payments boundary, store service, VIP, season pass.
- `src/platform/`: audio, notifications, PWA, live-ops config, i18n.
- `src/net/`: game-server client (device sign-in, RPC) and the sync engine (optimistic actions, offline queue).
- `server/`: Nakama module (`server/src`), Docker Compose, Caddy HTTPS, setup/backup scripts, smoke test.
- `src/ui/`: dome scene renderer, DOM views, modals and styles (framework-free).
- `tools/`: chroma-key CLI and core, placeholder sprite generator.
- `assets/raw/`: source sprites on #FF00FF. `public/sprites/` holds the keyed, game-ready sprites.
- `tests/`: vitest suites.
- `docs/readme/`: images used by this README. Full-res captures go in `docs/screenshots/` and aren't committed.

## Not yet built

- Online play covers accounts, saves, purchases, leaderboards, raids on real players, alliances and chat. Alliance help and rallies between real members are still simulated.
- Payments use the mock provider until the App Store / Play products and a native billing adapter exist. The server-side receipt checks are ready.
- Balance numbers are first-pass. They need tuning against real retention and conversion data.
- Offline builds simulate leaderboards locally. Rally allies, alliance help and PvP opponents are simulated in both modes (`rivals()` in `core/social.ts`).
- Native app wrappers (Capacitor, or a Unity/Godot port) and server push aren't built yet.
