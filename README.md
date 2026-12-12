# Abysmal Dominion

A 4X / SLG strategy game set on a sunken abyssal trench floor. At its centre is the brass-and-sandstone
**Abyssal Relic Magma Core** thermal reactor, ringed by pressurised glass-and-brass habitat domes, submersible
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

The settlement lives inside a pressurised glass-and-brass dome. It grows and changes architecture at each Magma Core tier, and each tier opens more plots on the deck.

**The Dome map** is a wide, pannable and zoomable painting of the dome floor: the far glass wall with open water behind it, and below it four eight-sided pads round a central reactor plaza, a moat, water channels and a submarine basin. `tools/dome-deck.py` makes the delivered layers game-sized (`public/sprites/dome/`): the painting, its light strips (blended over it, pulsing, tinted by the dome tier or skin) and a mask that lets sea life swim behind the glass panes only. The ground is 11,840 by 10,180 units (a unit is half a pixel at zoom 1), so a phone shows about a fifth of its width at the opening zoom and the player pans between districts. The four districts follow the painting, each spread across its own pad with open floor between buildings (five on each north pad, three rows of resource plots in the south-west, the yards round the basin in the south-east, and the Magma Core alone on the plaza). `tests/domeview.test.ts` checks that no building stands in water. Each building stands on it as its own structure on a round platform. The 21 sprites in `public/sprites/buildings/dome/` are cut from the building concept sheet by `tools/dome-sprites.py` (background removed, the sheet's level badge and label trimmed off, every platform aligned to the same base line); the Temple Arch and Thermal Mirror keep their older paintings. Each building has its own accent glow, animated details, and a nameplate showing a role icon, short name and level badge. Nameplates scale with the zoom, and `tests/domeview.test.ts` checks that none touches another nameplate or building.

**The painted Dominion (2.0, `src/ui/painted.ts`).** The Dominion is drawn in the painted 2.0 style: `public/sprites/dome/painted/floor.webp` (the empty dome: glass, ocean, deck, district pads, lamps, planting) is the floor, and each building stands on its plot as its own painting from `public/sprites/buildings/painted/<id>.webp`. Those are keyed from the magenta originals in `assets/painted/` (background pockets seen through the art are keyed too; purple parts of a building stay solid). `SLOTS` places all 29 plots on the painting by district (checked by `tests/painted-layout.test.ts`); `PAINTED` lists the buildings that have a 2.0 painting (all 23 since art pack 02); a building without one would keep its older sprite. A building not built yet shows dimmed, one under construction glows amber, locked plots show a lock plate and open plots a lit pad. Each plot is a button with the usual `data-act="selplot"`. One finger or the mouse pans, two fingers or the wheel zoom; the scene is kept across re-renders. The building sheets and the tier preview use the same paintings. The 3D view below is kept in the code but not mounted.

**Art pack 02 in the painted Dominion.** The floor is also shipped at twice the size (`floor@2x.webp`, the art team's 2398 × 2624 painting; same layout), picked by `srcset` on sharp screens. *Upgrade stages:* a building shows stage 2 from level 10 and stage 3 from level 20 (`stageOf`, `paintedStage`); `STAGE_ART` lists the stages painted so far and where each picture's pad middle is, and a stage not painted yet falls back to the one below. Stage pictures are `public/sprites/buildings/painted/<id>-s2.webp` / `-s3.webp`, keyed from `assets/painted/<id>-s2.png` / `-s3.png`; all 23 buildings have both (art pack 02 complete); the values line each stage's base front edge up with level 1. The stage pictures are colour-graded after keying to match the level 1 look (measured over all 23 level 1 paintings): lightness stretched so its 10th/90th percentiles go 60→28 and 202→222 with a 1.1 midtone curve, chroma ×1.37, and bright saturated lights (value > 200, saturation > 70) bloomed back over the picture with two blurs (5 px and 14 px) in screen mode at 0.8. The magenta originals in `assets/painted/` are the art team's ungraded files. *Life* (`src/ui/paintedlife.ts`): crew walk the deck between building doorsteps on a grid that keeps them off every pad (`DeckGraph`), more crew as more buildings stand (up to 10), each sent out by a building of their trade (`ROLE_OF`); fish, mantas, a shark, jellyfish and a whale swim past behind the glass, clipped by `glass-mask.webp` so they pass behind the dome's struts and rim. Sprites are in `public/sprites/dome/painted/life/` (crew: idle, 4 walking right, mirrored for left, and 4 walking away for heading up the screen; fish: 3 swim frames facing right, mirrored in code). Neither layer takes taps or touches game state; the loop runs at up to 30 fps only while the view is on screen, and reduced motion stops it. Checked by `tests/painted-life.test.ts`.

**The 3D Dominion (`src/ui/dome3d/`).** On any device with WebGL2 the Dominion is drawn as a real-time 3D scene instead of the painting (the painting stays as the fallback, and `?city=2d` forces it). No libraries: a small WebGL2 renderer (`renderer.ts`, `shaders.ts`) with a sun shadow map, a baked light map for lamp pools and window spill, moving caustics, emissive windows and light strips, bloom, ACES tone mapping and depth fog. Every model is built in code from a kit of parts (`mesh.ts`, `buildings.ts`): 23 buildings, each in five level bands (construction, 1–4, 5–9, 10–19, 20+) that add floors, annexes, accent skirts, pennants, brass trim and a crowned spire. `world.ts` builds the deck (streets with lit curbs, raised lots, gardens, greenhouses, fountains, lamps, coral and kelp), the glass dome (cut away wherever it would hide the deck), the seabed and reefs outside, schools of fish, sharks, mantas, turtles and whales, walking crew, and marine snow. `layout.ts` places each plot on its own lot (checked by `tests/dome3d-layout.test.ts`). The camera looks down at 52–64° (steeper as it zooms out); one finger or the mouse pans, two fingers or the wheel zoom. Each plot has a floating nameplate button with the usual `data-act="selplot"`, and a tap on a model presses it, so the game's own handlers run unchanged. Quality (pixel ratio, MSAA, shadow size, bloom) is picked from the device and stepped down when frames run slow; the view pauses when the app is hidden or another tab is open. The building sheets and the Next Dome Tier Preview use pictures rendered by the same view.

| District | Buildings |
|---|---|
| Central Core & Crew | Magma Core (the Abyssal Heart: the geode reactor in the middle of the deck), Thermal Exchanger, Thermal Mirror, Mess Hall (+1% output/level), Crew Quarters (+1% build speed/level), Sickbay (+2 crew health/level) |
| Resource & Vault Wing | 10 open plots (Kelp Farm, Ore Crusher, Gas Extractor, Alloy Smeltery, extra Exchangers), Pressure Vault |
| Naval & Military Wing | Drydock, Hullguard Bay, Spearhead Bay, Diver Bay, Goliath Hangar (each bay: +2% training speed/level for its own troop class), Medbay, Perimeter Bulkhead (+1.5% Home Dome defense/level) |
| Command, Research & Intel | Tactical Bridge (march slots and capacity), Covenant Hall (ally helps), Abyssal Lab (Trench Engineering), Sonar Array (daily sweep and Sonar Radar), Temple Arch |

Tapping a building opens its sheet: its working stations first (production and stores, troop cards with Train, beds and Heal, march slots, helps and so on), then the upgrade card (current to next level, cost, time, Upgrade).

| Tier | Magma Core | Dome | Opens |
|---|---|---|---|
| 1 | Lv 1–5 | **Salvage Pressure Dome**: riveted iron, patched glass, amber lamps | Magma Core, Thermal Exchanger, Medbay, Drydock, Mess Hall, Crew Quarters, Sickbay, Hullguard Bay + 4 open plots |
| 2 | Lv 6–10 | **Pressurized Brass Habitat**: ribbed frame, twin airlocks, lantern ring | Abyssal Lab, Sonar Array, Pressure Vault, Spearhead Bay, Diver Bay, Perimeter Bulkhead, Goliath Hangar + 2 plots |
| 3 | Lv 11–15 | **Sunken Vault Sanctuary**: temple ruins, stone walkways, submersible berth | Temple Arch, Tactical Bridge, Covenant Hall + 2 plots |
| 4 | Lv 16–20 | **Cobalt Spire Citadel**: concentric geodesic domes, mirror arrays | Thermal Mirror + 1 plot |
| 5 | Lv 21–30+ | **Sovereign Abyssal Metropolis**: palace dome with spires | 1 plot, prestige look on the world map |

- **Next Dome Tier Preview:** a button on the Magma Core panel (and above the scene) opens a side-by-side now/next render. It lists the new features, the newly unlocked plots and buildings, and how many levels to go.
- **Dome Skins** recolour the dome in the base view *and* on your world-map tile. They are sold in the Store's **Dome Skins** tab (Leviathan Bone $9.99, Abyssal Ember $14.99) or earned on the Relic Pass premium track (Magma Core Eclipse at Lv 15, Sovereign Pearl Crown at Lv 30).

![Dome tiers 1–5 plus a pass skin](docs/readme/dome-tiers.png)

## Progression & retention loops

| Loop | Where | Summary |
|---|---|---|
| **First-session curve** | `core/economy.ts` `magmaCoreSeconds` | Magma Core timers run 10s → 1m → 5m → 15m → 1h, then ×1.32 a level to Lv 15 and ×1.22 after. The 5-step tutorial (upgrade, claim, train, sub-level push, recruit) finishes in under 10 minutes. |
| **Bottlenecks** | `data/buildings.ts`, `core/actions.ts` | The Magma Core needs the Thermal Exchanger at L−1. Orichalcum enters costs from Lv 6. Costs step up ×1.62 a level after Lv 8. |
| **Locked mobile viewport** | `main.ts` `render()`, `ui/views.ts` chrome, `ui/styles.css` | `#app` is a 100dvh flex column with `overflow: hidden`, so the page never scrolls. It stacks a single-row resource bar (Power, Crystals, GAS/OBS/ORI/RAT, Searchlight Charge, Settings), the screen (`flex: 1; min-height: 0`) and a fixed 6-tab dock (Dominion, Heroes, Trench Map, Quests, Covenant, Events). A floating Quest Tracker pill shows the tutorial step or the next chapter quest, and the MOTD folds into its 📣 button. Surges, raids and offers are compact chips on the right edge. A "Queues (n/m)" tab on the left of Dominion and the Trench Map slides out the builder/research/training/march drawer. Dominion is a pannable full-screen city with building pins and a bottom sheet. Barracks, Archive, Sub-Level Push, Raids and the Store open from its side buttons. List screens pin their header, and only the body scrolls. |
| **Thermal survival** | `core/economy.ts` `thermal()` | The Magma Core and Thermal Exchangers make heat and burn Vent-Gas. Each tier raises cold/pressure demand. Every 6h an Abyssal Surge / Cold Current arrives (20-minute warning) and multiplies demand. A heat deficit wears down dome integrity, and integrity below 70% throttles production. Running out of gas cuts heat to 25%. |
| **Searchlight Charge** | `core/economy.ts`, `core/actions.ts`, `ui/seamap.ts` | A stamina-style pool: 120 Charge (+2 per Magma Core level), +1 every 5 minutes, with a live "+1 in m:ss · Full in Xh Ym" countdown. Fixed costs, no drain: **Scan** 10 (aimable beam for 18s), **SWEEP** 20 (360° pulse ring). The ＋ Recharge modal uses Small Battery Cells (+30) and Heavy Battery Packs (+100), which may go past the cap, offers an Instant Crystal Refill (+100; 60 → 800 Crystals, rising with each refill, 10 per UTC day) and links to Battery Supply Packs. |
| **Darkness & detection** | `ui/seamap.ts` | Targets in the dark are fully hidden. They show inside the Scan beam, or for ~4s after a SWEEP pulse (560 units) reaches them, marked only by a subtle cyan target ring with a compact level/name badge under it (also shown on tap). There are no callouts. The HUD radar keeps the sonar log of contacts you have found. |
| **Sonar Radar (Intel)** | `core/intel.ts`, `ui/views.ts`, `ui/seamap.ts` | Whiteout-style Lighthouse missions. Open it from the radar widget on the Trench Map or the SONAR RADAR button (cyan badge = new contacts or rewards waiting). 5 Sonar Contacts every 6 hours (6 from Radar Lv 5), with a live countdown; force a fresh batch with a Sonar Beacon or Crystals (100 → 400, 5 per UTC day). Leviathan Hunts (skill manuals, Orichalcum, Essence Stones), Distress Beacons (no battle: Bio-Signatures, crew recruits, Hydro-Accelerators), Abyssal Salvage (no battle: Crystals, Battery Cells, resources) and Mythic Trench Kraken Sightings (Covenant Rally with 4 allies). Locate pans the map to the contact and lights its cyan target ring; it costs no Searchlight Charge and no stamina. Rarity: Standard Ping, Deep Echo, Abyssal Anomaly, Trench Signature. Claimed dispatches raise the Radar Array from Lv 1 to Lv 20 (+1 Sonar Beacon per level), which brings more, rarer and richer contacts. |
| **Relic Gear** | `data/heroes.ts`, `core/heroes.ts` | Helm (Lethality, Attack), Harpoon (Attack, Piercing), Exosuit (Health, Pressure Armor) and Rebreather (Defense, Sortie Capacity). Enhancement goes from +1 to +100 with Orichalcum; the frame tiers are Standard Alloy, Reinforced Cobalt (+25), Deep-Sea Orichalcum (+50) and Abyssal Mythic (+75), glowing brighter every 10 levels. Mastery runs from 1★ to 5★ with Essence Stones (dropped by Leviathans and Trench Krakens), each star adding +20% to the piece's stats. |
| **Stamina** | `core/economy.ts` | 120 cap (+Prestige), 1 per 3 minutes, so it fills in about 6h. That brings players back 3–4×/day. Spent on Leviathans, Trench Kraken rallies and bounties. |
| **Red dots** | `core/progress.ts` `badges()` | Every tab shows a count for claimable quests, milestones, login, free chests, key pulls, ascensions, card claims and crucible attempts. |
| **Quests** | `data/content.ts` | 10 story chapters, each with lore and a chapter chest. A narrated intro on first launch. 7 daily quests feeding a 5-step activity track, and a 7-day login streak that resets after a missed day. Free supply drop every 4h. |
| **Events** | `data/content.ts` `SERVER_EVENTS` | Trench Kill Event, Covenant Mobilization and Trench Conquest rotate with tiered point rewards. The monthly Battle Of The Abyss has its own card (see below). 8h and 24h bounty boards rotate on their windows. |
| **Sublevel** | `core/actions.ts` | Endless multi-stage Sub-Level Push with a boss every 5 stages and first-clear rewards. Idle loot accrues from the deepest stage (12h cap; Prestige 4 auto-collects). |
| **World map** | `core/world.ts`, `core/tick.ts` | Leviathan hunts, Trench Kraken rallies (4 simulated allies join, loot is shared), vent/ruin capture, and The Sunken Citadel at (150, 150) on the 300 × 300 grid (see below). |
| **Heroes** | `data/heroes.ts`, `core/heroes.ts` | 9 heroes (3 Rare, 3 Epic, 3 Mythic). Silver and Gold Relic Keys with published odds and pity (Epic every 10 silver pulls, Mythic by 30 gold pulls). 5★ signature ascension, two skills each (manuals), 4 Relic Gear slots (see Relic Gear). |
| **PvP raids** | `core/pvp.ts` | Scout rival commanders (10 nearest by Magma Core level), raid for 50% of their lootable stock, limited by carry capacity. Targets refill over 6h. Incoming raids give a 15-minute warning and fight your home defense fleet, with the Habitat adding a wall bonus. Losing costs 25% of resources above the Vault-protected amount and raises a 30-minute Emergency Ghost Veil. A defense lost with no Ghost Veil up also lights a Thermal Breach (see Thermal Breach below). New players start under a 3-day Newcomer Ghost Veil. Ghost Veils in six durations take a dome out of PvP (see Ghost Veil below). Random or targeted relocation. Casualties beyond the infirmary cap die. |
| **Social** | `core/social.ts`, `core/actions.ts` | Global Power / Magma Core Level / Crucible leaderboards against 40 simulated rivals, with the gap to the next rank shown. Crucible runs 5 attempts a day. Covenant Help cuts timers by max(1 min, 1%) per help. |

Also: 21 research topics across three branches (archive levels up to 7), and troop tiers T1–T6.

![Quests with red dots](docs/readme/quests.png)

![PvP raids, story intro and settings](docs/readme/pvp.png)

## The Trench World Map, The Sunken Citadel and the Battle Of The Abyss

| System | Where | What it does |
|---|---|---|
| **300 × 300 grid** | `core/mapgeo.ts`, `ui/seamap.ts` | The world is a coordinate grid, X 0–299 and Y 0–299 (one coordinate is ten world units). A chip under the top bar reads out the (X, Y) and depth ring at the centre of the view while you pan and zoom; tapping it opens the coordinate jump (X, Y, Go, and shortcuts to the Citadel and your dome). |
| **Seabed terrain** | `ui/terrain.ts`, `public/terrain/`, `tools/trench-terrain.py` | One painted ocean floor anchored to world coordinates: a shelf of fine blue sediment, its cliff rim and the open trench south-west of the starting dome at (51, 244), rippled sand across the rest of the grid. It pans and zooms with the map; domes, labels, routes and controls are drawn over it. See Trench Map terrain below. |
| **Depth rings** | `core/mapgeo.ts`, `core/spawns.ts`, `core/gather.ts` | Three rings radiate from (150, 150). **Outer Shelf**: lower-level monsters, starter nodes, new-commander territory. **Mid-Trench**: mid-level nodes and elite packs. **Abysmal Core**: high-yield nodes, top-tier bosses and the Dead Zone. Monsters and node levels are seeded by ring. |
| **The Sunken Citadel** | `core/citadel.ts`, `ui/citadel.ts` | The oversized fortress at (150, 150), venting a plasma vortex. Round it lies the **Dead Zone**: flat, barren seabed where Covenants teleport their domes to stage sieges and rallies. The inner core ring blocks teleports. Tapping the Citadel opens its drawer: controlling Covenant, reigning Lord Abyss, buffs and the battle countdown. |
| **Dome teleport** | `core/citadel.ts` `teleportDome` | Tap open seabed (or jump to a coordinate) and teleport your dome there. A staging jump onto the Dead Zone costs 60 Crystals; anywhere else costs 1,500. Random relocation stays at 200. |
| **Battle Of The Abyss** | `core/citadel.ts`, `core/reign.ts` | Monthly, server-wide, six hours long (the first opens a week in; the day before is the Muster). Covenants rally, attack and defend; every second a Covenant occupies the Citadel adds to its total. The longest total occupation wins and its leader is crowned **Lord Abyss**, shown on their profile, their dome's nameplate and the Citadel herald. |
| **Reign rewards** | `core/reign.ts` | Until the next battle: +5% production for every commander (Abyssal Tithe); +10% attack, +10% hull HP, +10% march speed and +15% dredging for the reigning Covenant; the Citadel's vent income for the holder; a daily Citadel Tribute for every member, with a crown's share for Lord Abyss. |

Player groups are called **Covenants** everywhere in the game. A few save and server field names (`world.pacts`, `world.playerPact`, `state.pact`, the `ad_pact_*` RPCs and the `pact` chat channel id) keep their old spelling so existing saves and the deployed game server keep working; nothing a player sees uses them.

## Platform (`src/platform/`)

- **PWA (`public/manifest.webmanifest`, `public/sw.js`):** installable to the home screen and works offline. The service worker registers only in production builds.
- **Notifications (`notify.ts`):** opt-in local reminders for builds, research, training, full stamina, surge warnings, free chests and incoming raids. They fire while the game or the installed app is alive. Server push needs the backend (issue #2), and `upcoming()` already builds its payload.
- **Audio (`audio.ts`):** all sound effects and the ambient "abyss drone" are synthesized with WebAudio, so the game ships no audio files. Sound effects and music toggle separately.
- **Live-ops (`liveops.ts`, `public/liveops.json`):** fetched at startup with no caching, then validated and clamped before use. It controls:
  - offer value targets, and pop-up caps (it can only tighten them)
  - per-event point multipliers, such as double-points weekends
  - a message-of-the-day herald
  - compensation mail, which can carry only low-risk grants: Crystals, resources, keys, stamina, Hydro-Accelerators and Ghost Veils
- **i18n (`i18n.ts`):** string table with English, Spanish, Portuguese and German for the UI chrome, chosen automatically from the browser language. Most panel text is still English; move strings into the table to localize the rest.
- **Settings (⚙ in the top bar):** sound, music, notifications, language and install. Animations are turned off under `prefers-reduced-motion`.

## Game server (`server/`)

Optional online mode backed by a [Nakama](https://heroiclabs.com/nakama/) server (free, open source) and PostgreSQL in Docker. It runs on a ~$7–10/month cloud machine. **Setup guide: [server/README.md](server/README.md).**

- **Server-authoritative:** the server owns every save and runs the same rules as the client (`src/core/commands.ts`). Clients send actions, never save files, and the server clock drives all timers.
- **Validated input:** every action's arguments are type- and range-checked, so tampered requests are refused.
- **Receipt-verified purchases:** real-money purchases are checked through Nakama's Apple/Google validation. Receipts are single-use.
- **Real leaderboards:** global Power and Magma Core rankings across all players.
- **Multiplayer:** scout and raid real players (the defender is warned ahead), found or join Covenants (with a Warlord charter: tier titles, badges, locks and flags), set a portrait or photo avatar, and chat in Universe, Covenant and Private channels. Chat has a profanity filter, rate limits, report and block buttons, and admin mutes.
- **Offline fallback:** actions apply instantly and queue while the server is unreachable. Recruits and battles wait for the server's result.

```bash
./server/setup-env.sh --testing && npm run server:up && npm run server:smoke
npm run dev   # open http://localhost:5173/?server=/
```

Without a server configured, the game stays single-player and saves on the device.

## CI

`.github/workflows/ci.yml` runs on every push and pull request. It typechecks and builds the game, runs the unit tests, the sprite magenta gate and the no-dev-tools bundle check, then builds the server module, starts real Nakama + PostgreSQL in Docker and runs the end-to-end and multiplayer smoke tests.

## Monetization architecture (`src/monetization/`)

- **`catalog.ts`** has typed SKUs, each with a price (real money, Crystals or free), `Grant`s, limits and optional requirements (Prestige level, tutorial done). Headline SKUs:
  - **$0.99 First Top-Up:** Mythic hero Korrath "Trench-Eye" Vane + Mythic Relic Harpoon. Unlocks once the tutorial is done and pops automatically at that moment.
  - **Permanent Builder Drone (second build queue):** $4.99 ($2.99 intro offer when the builder is busy), or a Crystal rental.
  - **Supply Cards:** $4.99 Basic and $9.99 Elite. Daily Crystals, stamina and Hydro-Accelerators, claimed each day.
  - **$19.99 Season Relic Pass:** 30 levels, free and premium tracks, two exclusive dome skins.
  - **Also:** key packs, Bio-Signature chests, Hydro-Accelerators, stamina, Crystal packs from $0.99 to $99.99, and the skins.
- **`prestige.ts`**: Prestige 1–12. Permanent build/research/train/production/attack buffs, free-finish window, extra march queues, stamina cap, auto-gather from Prestige 5, idle auto-collect from Prestige 4. Prestige packs: free daily, $0.99 daily, $4.99 weekly (Prestige 3), $99.99 Sovereign (Prestige 8). 100 Prestige points per USD.
- **`offers.ts`**: context-triggered pop-ups. They fire on a resource shortfall, a busy builder, a timer of 2h or more, a lost battle, empty stamina, tutorial completion or a new Magma Core tier.
  - **Price ladder:** $0.99 → $4.99 → $19.99 → $49.99 → $99.99. Non-payers start at $0.99, and payers are offered the rung above their largest purchase.
  - **Contents:** each offer is built to a value target and labelled with its computed value ("600% VALUE!"). The badge is capped at 1000%.
- **`valuation.ts`**: value badges are computed from Crystal-equivalent contents, never hand-typed.
- **`compliance.ts`**:
  - published odds (an odds modal is on every random item)
  - paid random items hidden for BE/NL
  - pop-ups capped at 6/day with a 10-minute global cooldown
  - optional spend cap for minors
- **`payments.ts` / `store.ts`**: `PaymentProvider` and `ReceiptValidator` boundary with a mock provider. `StoreService` covers limits, receipts, grants, Prestige points and analytics events.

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
- The current sprites are **placeholders** generated by `tools/generate-placeholder-sprites.mjs` (SVG → Chromium → PNG on magenta). The four hero base sprites have drop-in slots: `magmacore.png` (Abyssal Relic Magma Core), `dome.png` (Pressurized Dome), `subdock.png` (Brass Submersible Dock) and `temple_arch.png` (Ancient Temple Arch). Put the final #FF00FF art in `assets/raw/` under those names and run `npm run sprites`. Don't rerun `sprites:placeholder` after that, because it overwrites them.

![Chroma key before/after](docs/readme/chroma-key.png)

## Battle crucible

Every fight (solo hunt, dome siege, rally boss, Sub-Level stage, Distress Beacon) plays out over a deep-sea floor.

- **Painted backdrop (optional):** add a portrait painting at `public/images/battle_crucible_bg.png` and every battle uses it, scaled to cover the screen. No code change is needed; the game looks for the file once per session.
- **Drawn fallback:** without that file, `src/ui/crucible.ts` paints the seabed on a canvas each battle: silt and sand ripples, trench fissures, rock outcrops, sunken ruins (colonnades, steps, fallen column drums, a broken arch), dim coral and caustic light pools. Caustic light, motes and bubbles drift over either backdrop.
- **Effects:** torpedo wakes, muzzle flashes, shockwaves, sparks and bubbles are particles on a second canvas, stepped by the battle clock so `1x` / `2x` apply to them. Damage numbers, heralds and hero call-outs stay DOM text above them.
- **Palette:** cyan, electric blue, emerald and violet only. Three older sprites that carry warm colours (the rival dome, the vent outpost and the Sentinel) are recoloured for the crucible at load (`WARM_ART` in `src/ui/battle.ts`); the files themselves are untouched.

## Battle Log and Kill Cam (`src/ui/killcam.ts`, `src/ui/killcamfx.ts`)

Every combat report opens as a Battle Log: the verdict, the Kill Cam replay viewer with your fleet's status on its left and the target's gauge on its right, the Hangar Bay, the Tactical Timeline, then the fleet ledger and spoils. Tapping a timeline row replays that moment in the viewer.

- **Timeline:** `timelineOf(report)` derives the rows from the battle the core already resolved (nothing new is saved): the sonar contact, then per round each hero skill, the torpedo volley and the enemy's counter-attack (or the Defense Matrix when it does no damage). Each row carries both gauges before and after, so the screen can show any moment.
- **State:** one store in `killcam.ts` holds the bound battle, the selected row, the playback status (`idle`, `loading`, `playing`, `ended`), the source on screen (`canvas` or `video`), a request token and the live gauge values. The log's markup is a function of that store. Selecting a row patches the open log in place instead of re-rendering the app, and the viewer's canvas and `<video>` live in one persistent element that is moved back into the markup after every app render, so a clip is never restarted or blanked.
- **Drawn clips:** `killcamfx.ts` draws each moment on a canvas as a top-down tactical read-out: a wireframe trench, the lead sub and escorts, and a wireframe target (Kraken, Leviathan, pack, dome or rival fleet). Reduced motion shows each clip's last frame.
- **Filmed clips (optional):** list `.mp4` or `.webm` files in `public/killcam/clips.json` and they play in place of the drawn clip. Keys are `<model>.<kind>`, most specific first: `kraken.volley.kill`, then `kraken.volley`, then `*.volley`. Models: `kraken`, `beast`, `pack`, `dome`, `fleet`. Kinds: `contact`, `skill`, `volley`, `counter`. A value is a file name inside `public/killcam/`, or `{ "src": "kraken_volley.mp4", "impact": 1.4 }` where `impact` is the second the hit lands (the gauges move then; default 55% of the clip). A missing, broken or slow file falls back to the drawn clip.

## Ghost Veil (`src/core/veil.ts`, `src/ui/veil.ts`, `src/ui/veilfx.ts`)

The Ghost Veil is the game's only dome protection: a spectral dome that takes a Home Dome out of PvP. Nothing in the game is called a shield.

| Part | Where | What it does |
|---|---|---|
| **Six tiers** | `core/veil.ts` `VEILS`, `monetization/catalog.ts` | 2-Hour, 8-Hour, 24-Hour and 3-Day Ghost Veils cost 120 / 400 / 1,000 / 2,500 Crystals. The 7-Day comes in the **Weekly Fortress Pack** ($9.99) and the 30-Day in the **Monthly Sovereign Pack** ($29.99). Purchases, quest chests and mail (`{ "type": "veil", "tier": "24h", "amount": 1 }`) go to the inventory, `state.veils`. Every commander starts with one 8-Hour Ghost Veil. |
| **One timer** | `state.pvp.veilUntil`, `veilKind`, `veilCooldownUntil` | `useVeil` raises a veil from the inventory. A new veil replaces the one that is up (the timer is overwritten, not extended), so the client asks first. New commanders start under a 3-day Newcomer Ghost Veil; a lost defense raises a 30-minute Emergency Ghost Veil. |
| **Incoming lock** | `core/pvp.ts`, `core/realpvp.ts`, `core/actions.ts` | A veiled dome cannot be scouted, raided or rallied against. A fleet already on its way bounces on arrival with the log entry `Target Dome Protected by Ghost Veil`: no battle, no losses, no loot. Rival strongholds on the map raise veils of their own (`rivalVeilUntil`). |
| **Outgoing lock** | `veilGate`, `shatterVeil` | Under a veil you can hunt trench monsters, answer Stranded Pod beacons, gather, capture vents and ruins, and sail in Covenant Hunts. Scouting or attacking another commander, or marching on The Sunken Citadel, is refused with `VEIL_CONFIRM` until the command carries the go-ahead flag; the client shows the shatter warning, and going ahead breaks the veil and starts a 15-minute cooldown. The gate is the last check, so the warning only appears for an action that would otherwise succeed. The game server applies the same rules (`shatter: true` on `ad_scout` and `ad_raid`). |
| **Screens** | `ui/veil.ts` | The HUD buff chip (head of the alert rail on the Dominion and Trench Map, with a glyph on the avatar everywhere), the inventory with its six silver-bulkhead item cards, the overwrite and shatter prompts, the status card in the dome popup and the Raids screen, and the store shelf. Countdowns read `HH:MM:SS`, or `DDd HHh` beyond a day, and tick through `[data-veil]`. |
| **Map dome** | `ui/veilfx.ts`, `.gv-*` in `ui/styles.css` | A hexagonal lattice laid over a hemisphere and projected at the base sprites' three-quarter angle, cyan at the crown to violet at the rim. Only the camera-facing side is drawn and every line is clipped at the rim, so the pattern stops where the dome meets the seabed and nothing is drawn under the base. |

**Hooking the dome onto a map object.** `veilAt(state, X, Y)` answers whether the dome on a grid coordinate is veiled (`tileVeil(state, tile)` when you already hold the tile):

```ts
import { veilAt } from './core/veil';
import { VEIL_FIT, veilDome } from './ui/veilfx';

const v = veilAt(state, 51, 244);                  // null, or { until, kind, yours, tile }
const gv = v ? veilDome(spriteWidth, VEIL_FIT.home) : null;
// <div class="sea-obj veiled"> ${gv.back} <img src="…base sprite…"> ${gv.front} </div>
```

`back` (the far half of the rim, `z-index: -1`) goes before the sprite and `front` after it. `VEIL_FIT` holds, per sprite, where the footprint sits: the dome's centre height and radius as fractions of the sprite's width. `installVeilArt()` injects the lattice once as a CSS image, so rebuilding the map costs nothing extra.

**Opacity and blending.** The glass is plain alpha (a radial tint from 2% at the centre to about 30% at the edge) so the base stays readable. The lattice and the violet energy veins use `mix-blend-mode: screen`, which keeps the lines bright over the dark hull; `overlay` would dim them there. Ripple rings, veins and sparks animate `opacity` and `transform` only, and stop under `prefers-reduced-motion`. On the zoomed-out World Map the dome is too small to read, so the pin gets a cyan and violet halo and its badge carries the glyph and the countdown.

**Painted art (optional).** Put a transparent PNG of the dome at `public/sprites/map/ghost_veil.png` (4:3, cropped to the dome's outline, rim on the bottom edge) and it replaces the drawn lattice and veins with no code change.

## Thermal Breach (`src/core/breach.ts`, `src/ui/breach.ts`)

A dome that loses a Dome Siege defense with no Ghost Veil up starts to burn: `thermalBreachActive(state)` is true, the map shows the Thermal-Breach artwork in place of the dome, and Base Hull Integrity drains until the burn ends or the hull gives out.

| Part | Where | What it does |
|---|---|---|
| **Ignition** | `igniteBreach`, called from `core/pvp.ts` and `core/realpvp.ts` | A lost defense lights a 30-minute burn (`BREACH_BURN_MIN`) and then raises the Emergency Ghost Veil. A dome that is already veiled never loses a defense, so it never burns. Losing again while burning restarts the 30 minutes. |
| **Hull drain** | `burnHull`, `burnRate`, stepped from `core/tick.ts` | 2.5 hull points a minute (`BREACH_DRAIN_PER_MIN`), 75 over a full window; Dome Integrity research slows it by up to half. The hull does not regenerate while it burns. The tick steps in 60-second slices that end exactly on the burn's last second, so offline catch-up gives the same result as watching it. |
| **Extinguish** | `extinguish`, command `extinguish` | Ends the burn at once for 4 Crystals per minute left (rounded up), 10 at least: 120 for a fresh breach. |
| **Repair** | `repairHull`, `repairQuote`, command `repairhull` | Restores hull for Abyssal Ore (`8 + 4 × Magma Core level` a point) and Hydrothermal Gas (`5 + 3 × Magma Core level` a point). When stores fall short it repairs as many whole points as they cover. It works during a burn (the burn keeps draining) and after one. |
| **Forced Random Teleport** | `settleBreach`, `forcedTeleport`, `landingCheck` in `core/citadel.ts` | At 0 hull the breach is cleared and the dome jumps to a random open coordinate on Ring 3 or Ring 4 (`FORCED_TELEPORT_RINGS`). Rings count outward from The Sunken Citadel: 1 Dead Zone, 2 Abysmal Core, 3 Mid-Trench, 4 Outer Shelf (`ringAt`). Marches against the old coordinate are cleared: the simulated incoming raid is dropped, and a real raid that sailed before the jump finds empty water (`lostTrail`, `breach.movedAt`). Your own fleets at sea come home to the new coordinate. The hull is rebuilt to 40% (`BREACH_REBUILT_HULL`) and a notice with the old and new `(X, Y)` is kept in `state.breach.notice` until `breachack`. |
| **Screens** | `ui/breach.ts`, `.tbm` / `.tbn` / `.sea-burn` in `ui/styles.css` | Tapping a burning dome opens the silver-framed **Thermal Breach Status** screen: burn timer, live hull gauge with a forecast, Extinguish and Repair with their costs. The alert rail carries a breach chip on the Dominion and Trench Map, the dome's nameplate gets a clock and a hull bar, and the Forced Teleport notice opens on its own. Everything live ticks through `[data-breach]` hooks (`refreshBreach`), so no re-render is needed between seconds. |
| **Map art** | `breachArt`, `BREACH_FIT`, `public/sprites/map/thermal_breach.webp` | The sprite is 1.52 dome-widths wide, centred on the dome's footprint, and its alpha fades to zero inside its own box. A burning dome is stacked beneath every other map object (`z-index: 1`), so the jets pass behind neighbouring domes and their badges and never cover them. The Emergency Ghost Veil's hex dome is not drawn over a burning dome; its countdown stays. |

**Hooking the state onto a map object.**

```ts
import { breachAt, thermalBreachActive } from './core/breach';
import { breachArt, breachPlate } from './ui/breach';

thermalBreachActive(state);                        // is my dome burning?
const b = breachAt(state, 51, 244);                // null, or { until, startedAt, attacker, hull, tile }
// <button class="sea-obj burning swapped" data-act="breach" style="z-index:1"> ${breachArt()} … ${breachPlate(state, b)} </button>
```

**Regenerating the sprite.** The source painting is `assets/art/2118.jpg`. `tools/thermal-breach-sprite.py` (Python with Pillow, numpy and OpenCV) cuts the structure out of the seabed, keeps the plasma jets and vent plumes as soft alpha, removes the attacking submarine, and moves every warm hue in the painting (rust plating, copper pipes, olive kelp) into the game's steel blue, cyan, emerald and violet:

```sh
python3 tools/thermal-breach-sprite.py assets/art/2118.jpg public/sprites/map/thermal_breach.webp
```

If the sprite is missing, the map falls back to the drawn breach effect (`thermalBreach` in `ui/thermal.ts`).

## Trench Map terrain (`src/ui/terrain.ts`, `tools/trench-terrain.py`)

The seabed under the Trench Map is a single picture of the whole world, built from the approved reference screenshot `assets/art/2135.png` (the view centred on X 51, Y 244 at the default phone zoom). It holds only seabed. There is no drawn scenery on the map any more: the vector ridges, boulders, pebbles, kelp, crystal clusters and vent chimneys are gone. The Dead Zone keeps its markings, drawn over the sand.

| Part | Where | What it does |
|---|---|---|
| **Builder** | `tools/trench-terrain.py` | Keeps every seabed pixel the reference shows, at the reference's own scale and position, and masks out the interface. The masked areas and the rest of the world are assembled from the reference's own pixels by guided patch synthesis: sand and rock are matched with the lighting divided out, joined along minimum-cut seams, and lit again from a smooth field that continues the reference's light. The cliff is one rim, continued north-west and south of the reference frame, so no cliff repeats anywhere. A few stones are set down away from map locations. The run is seeded, so it gives the same terrain every time. |
| **Asset** | `public/terrain/` | `t<i>_<j>.webp`: 8 × 8 cells of 512 px with a 32 px overlap, at the reference's pixel scale (about 0.98 world units per pixel). `lo<i>_<j>.webp`: the same picture as 2 × 2 half-resolution quarters. `terrain.json`: the geometry. About 2.5 MB in all. The picture reaches about 400 units past every edge of the map and sinks into the same navy as the map's background. |
| **Renderer** | `ui/terrain.ts`, `.sea-terrain` in `ui/styles.css` | `terrainHtml()` places the layer in world units as the first child of `.sea-world`, so it moves with the camera like everything else. The quarters are always in the page. `syncTerrain()` runs on every camera change: it loads the sharp cells in view plus a margin and lets go of the ones left far behind. The zoomed-out World Map shows the quarters only. |
| **Overlays** | `ui/seamap.ts` `DARK_A` / `DARK_VAR`, `.sea-mist` and the vignette in `ui/styles.css` | The depth fog, drifting mist and vignette are thin, so the sand on screen keeps the reference's colour and light. |

**One layer.** Everything in the world (seabed, depth rings and labels, domes, pins, fog, routes, fleets) is a child of `.sea-world`, which the camera moves with a single `translate3d() scale()` (`camTransform` in `ui/seamap.ts`). `will-change: transform` is deliberately not set on it: with it the browser keeps the whole 3000 × 3000 world rastered at full size on the zoomed-out World Map, and phones drop cells (blank bands across the map and HUD). `clampCam` keeps the view inside the painted seabed.

**Rebuilding.** `python3 tools/trench-terrain.py assets/art/2135.png public/terrain` (Python with Pillow, numpy, scipy and OpenCV; about three minutes). `TERRAIN_REGION=x0,y0,x1,y1` builds only part of the master while tuning, and `--cells master.png out_dir` cuts cells again from a saved master. If the geometry changes, update `TERRAIN` in `src/ui/terrain.ts` to match `terrain.json`; `tests/terrain.test.ts` compares the two and checks that every tile exists.

## Commander Profile, owner tools and the anti-bully rules

**Commander Profile** (`src/core/profile.ts`, `src/data/cosmetics.ts`, `src/ui/profile.ts`). Tap the Power badge (top
left), or Customize on your dome's map card. Commander and dome names are 3 to 18 clean characters, changed any time
(`rename`, `domename` commands) and kept in `commander` / `domeName`. Nameplate frames (Standard Steel, Cobalt Trench,
Bioluminescent Cyan, Abyssal Sovereign Violet, the exclusive Warden Crest) wrap `[TAG] Dome Name` on the Trench Map
pin, the profile, the Ghost Veil menu and Battle Logs. Dome skins (Abyssal Citadel, Leviathan Bastion, Void Spire, the
exclusive Warden Aegis) recolour the dome inside your Dominion and tint the map dome with a drawn crest.

**Owner tools** (`src/utils/devEnforcer.ts`, `src/core/enforcer.ts`). Never on a player's HUD. They open in a dev
build, for a save marked `isDeveloperOwner`, or by tapping the crest on the Commander Profile seven times and entering
the owner key. Build with `VITE_DEV_KEY=<key>` to enable that trigger: only the key's SHA-256 goes in the bundle
(`vite.config.ts`), never the key, and a build without it has no trigger. Online, the game server decides: set
`OWNER_USER_IDS` (account ids separated by semicolons; the panel shows yours) and the server stamps the owner flag itself on
every request, so the `enforcer` command is refused for everyone else. Grants: all frames and skins, capped
resources, +10 of every Ghost Veil tier, a maxed Magma Core with full hull and Searchlight, Enforcer Overdrive
(+400% fleet stats), and test domes (a bully and a small dome) near your own.

**Anti-bully rules** (`src/core/warden.ts`). An attacker more than 2.5x the defender's power is bullying: the plunder
is scaled by `(2.5 / gap)^2` (floor 10%), and three such raids in 72 hours flag the commander an **Abyssal Predator**
(pulsing badge on the pin, harder Warden hunts). Raiders that hit you twice are tagged **Rogue**. Smaller allied domes
sit on the map: post a **Guard Fleet** on one for 8 hours and it meets any raider first with your subs, heroes and
research (the dome shows a Guarded shield). A small dome that reaches 0% hull is force-teleported to a safe Outer
Shelf coordinate with a 2-hour grace period; your own forced teleport now prefers the Outer Shelf and raises a
2-hour Recovery Ghost Veil. Guard Fleets cover the simulated domes; real-player raids use the loot scale and flags.

## Dome teleports (`src/core/citadel.ts`, `src/core/seabed.ts`, `server/src/sectors.ts`)

Two items move the dome; both run through the shared command table, so the same rules decide offline and on the
server.

- **Random Teleport** (`relocate`): the server (or the save's seeded RNG offline) picks clear seabed outside the Dead
  Zone and returns the coordinate. **Exact Teleport** (`teleport X Y`): tap **Choose a spot** on the home dome's card,
  then tap the seabed or type coordinates. The footprint is cyan when the dome fits and red with the reason when it
  does not.
- **One rule set** (`landingCheck`): inside the 300 x 300 grid and off its edge, outside the Citadel's core ring, not
  over the abyss drop-off, and clear of every dome (simulated, allied, staged and real), held vent, ruin, resource
  node and live monster. The abyss mask (`src/data/trenchMask.ts`) is generated from the terrain art by
  `tools/trench-mask.py`.
- **Fleets:** teleporting is refused while any fleet is at sea ("Recall your fleets before teleporting"). Nothing is
  recalled automatically.
- **Cost:** one item, spent only after the dome has landed. New commanders start with 2 Random and 1 Exact; more cost
  200 / 1,500 Crystals (`tpbuy`). Staging on the Dead Zone rim during the Battle Of The Abyss stays a 60-Crystal jump.
- **Arrival:** monsters re-home around the new position, inbound raids lose the dome, and the Searchlight lights the
  new water (`revealArrival`).
- **Online:** real domes are listed in one registry object (`world/domes`). The server stamps the caller's save with
  the domes near the target before running the command, so a tampered request onto an occupied or blocked coordinate
  is refused; the registry is written in the same version-checked write as the save. Commanders within 60 cells of the
  old or new coordinate get notification code 101; the client listens on Nakama's socket (`src/net/socket.ts`) and
  re-syncs, with a 15-second sync on the map as the fallback. A new commander whose starting coordinate is taken is
  anchored on free Outer Shelf seabed.

## Legal pages (`public/legal/`, `docs/legal/README.md`)

Terms of Service and EULA, Purchases and Refund Policy, Privacy Policy and Community Rules are static pages served at
`/legal/`. They are linked from the opening screen, Settings and the Shop (`legalLinks()` in `src/ui/common.ts`).
`docs/legal/README.md` lists what version 2.0 changed, what is still open, the store-listing fields that need the
URLs, and the points for a lawyer to review.

## Layout

- `src/data/`: static game definitions (buildings, dome tiers/plots/skins, heroes, content, research). Balance lives here.
- `src/core/`: simulation (state, economy, actions, progress, social, PvP, grants, tick, combat, heroes, world, save).
- `src/monetization/`: catalog, offers, valuation, compliance, payments boundary, store service, Prestige, season pass.
- `src/platform/`: audio, notifications, PWA, live-ops config, i18n.
- `src/net/`: game-server client (device sign-in, RPC) and the sync engine (optimistic actions, offline queue).
- `server/`: Nakama module (`server/src`), Docker Compose, Caddy HTTPS, setup/backup scripts, smoke test.
- `src/ui/`: dome scene renderer, DOM views, modals and styles (framework-free).
- `tools/`: chroma-key CLI and core, placeholder sprite generator, Thermal-Breach sprite script, Trench Map terrain builder.
- `assets/raw/`: source sprites on #FF00FF. `public/sprites/` holds the keyed, game-ready sprites. `public/images/` is for full-screen paintings (the optional `battle_crucible_bg.png`). `public/killcam/` holds the optional Kill Cam clips and their `clips.json`. `public/sprites/map/ghost_veil.png` is the optional painted Ghost Veil dome. `public/terrain/` holds the Trench Map's seabed cells. `assets/art/` holds source paintings that are not on a chroma key (`2118.jpg`, the Thermal-Breach dome; `2135.png`, the Trench Map seabed reference), and `public/sprites/map/thermal_breach.webp` is the sprite cut from it.
- `tests/`: vitest suites.
- `docs/readme/`: images used by this README. Full-res captures go in `docs/screenshots/` and aren't committed.

## Not yet built

- Online play covers accounts, saves, purchases, leaderboards, raids on real players, Covenants and chat. Covenant help and rallies between real members are still simulated.
- Payments use the mock provider until the App Store / Play products and a native billing adapter exist. The server-side receipt checks are ready.
- In-app account deletion (required by Apple before submission) and the company details in the legal pages.
- Balance numbers are first-pass. They need tuning against real retention and conversion data.
- Offline builds simulate leaderboards locally. Rally allies, Covenant help and PvP opponents are simulated in both modes (`rivals()` in `core/social.ts`).
- Native app wrappers (Capacitor, or a Unity/Godot port) and server push aren't built yet.

### Living effects (painted view)
`src/ui/paintedfx.ts` draws a light canvas + CSS layer over the painted dome: furnace smoke and steam from stacks, embers from lava, violet plasma arcs and orbiting sparks around the Magma Core crystal, window and lamp glow flicker, crystal glints, rising bubbles, marine snow, drifting caustics and a glass sheen. Emitter spots per sprite live in `src/ui/paintedfx-spots.json`. Runs at 30 fps only while the view is on screen, caps particles at 900, and turns off for reduced-motion users. Purely visual — no gameplay data is touched.
