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
npm test             # 48 unit tests: pacing, dome tiers, thermal, gacha, offers, store, quests, combat, chroma key
npm run build        # typecheck + production bundle → dist/
npm run sprites      # re-key assets/raw/*.png (#FF00FF) → public/sprites/*.png
```

The dev clock (×1 / ×60 / ×600 / +1h) shows in dev builds, or with `?dev`. The console handle is `ad.state`.

## The expanding dome (`src/data/dome.ts`, `src/ui/dome.ts`)

The settlement lives inside a pressurised glass-and-brass dome. It grows and changes architecture at each Obelisk tier. Each tier unlocks new inner plots and a larger 2.5D projection.

| Tier | Obelisk | Dome | Unlocks |
|---|---|---|---|
| 1 | Lv 1–5 | **Salvage Bathysphere**: riveted iron, patched glass, amber lamps | Obelisk, Furnace, Habitat, Barracks + 4 open plots |
| 2 | Lv 6–10 | **Pressurized Brass Habitat**: ribbed frame, twin airlocks, lantern ring | Tide Archive, Relic Beacon, Vault + 3 plots |
| 3 | Lv 11–15 | **Sunken Vault Sanctuary**: temple ruins, stone walkways, submersible berth | Ancient Temple Arch, Brass Submersible Dock, Alliance Hall + 3 plots |
| 4 | Lv 16–20 | **Orichalcum Spire Citadel**: concentric geodesic domes, mirror arrays | Thermal Mirror Array + 3 plots |
| 5 | Lv 21–30+ | **Sovereign Abyssal Metropolis**: golden palace dome with spires | 4 plots, prestige look on the world map |

- **Next Dome Tier Preview:** a button on the Obelisk panel (and above the scene) opens a side-by-side now/next render. It lists the new features, the newly unlocked plots and buildings, and how many levels to go.
- **Dome Skins** recolour the dome in the base view *and* on your world-map tile. They are sold in the Store's **Dome Skins** tab (Leviathan Bone $9.99, Abyssal Ember $14.99) or earned on the Relic Pass premium track (Obelisk Eclipse at Lv 15, Sovereign Gilded Crown at Lv 30).

![Dome tiers 1–5 plus a pass skin](docs/readme/dome-tiers.png)

## Progression & retention loops

| Loop | Where | Summary |
|---|---|---|
| **First-session curve** | `core/economy.ts` `obeliskSeconds` | Obelisk timers run 10s → 1m → 5m → 15m → 1h, then ×1.32 a level to Lv 15 and ×1.22 after. The 5-step tutorial (upgrade, claim, train, expedition, recruit) finishes in under 10 minutes. |
| **Bottlenecks** | `data/buildings.ts`, `core/actions.ts` | The Obelisk needs the Furnace at L−1. Orichalcum enters costs from Lv 6. Costs step up ×1.62 a level after Lv 8. |
| **Thermal survival** | `core/economy.ts` `thermal()` | The Obelisk and Furnaces make heat and burn Vent-Gas. Each tier raises cold/pressure demand. Every 6h an Abyssal Surge / Cold Current arrives (20-minute warning) and multiplies demand. A heat deficit wears down dome integrity, and integrity below 70% throttles production. Running out of gas cuts heat to 25%. |
| **Stamina** | `core/economy.ts` | 120 cap (+VIP), 1 per 3 minutes, so it fills in about 6h. That brings players back 3–4×/day. Spent on beasts, rallies and bounties. |
| **Red dots** | `core/progress.ts` `badges()` | Every tab shows a count for claimable quests, milestones, login, free chests, key pulls, ascensions, card claims and arena attempts. |
| **Quests** | `data/content.ts` | Chapter quests with a chapter chest, 7 daily quests feeding a 5-step activity track, and a 7-day login streak that resets after a missed day. Free supply drop every 4h. |
| **Events** | `data/content.ts` `SERVER_EVENTS` | Trench Kill Event, Alliance Mobilization and Sanctum Throne Clash rotate with tiered point rewards. 8h and 24h bounty boards rotate on their windows. |
| **Expedition** | `core/actions.ts` | Endless multi-stage Trench Expedition with a boss every 5 stages and first-clear rewards. Idle loot accrues from the deepest stage (12h cap; VIP 4 auto-collects). |
| **World map** | `core/world.ts`, `core/tick.ts` | Beast hunts, Guardian rallies (4 simulated allies join, loot is shared), vent/ruin capture and the Sanctum. |
| **Heroes** | `data/heroes.ts`, `core/heroes.ts` | 9 heroes (Rare/Epic/Mythic). Silver and Gold Relic Keys with published odds and pity (Epic every 10 silver pulls, Mythic by 30 gold pulls). 5★ shard ascension, two skills each (manuals), 4 Relic Gear slots that promote Salvage → Mythic. |
| **Social** | `core/social.ts`, `core/actions.ts` | Global Power / Obelisk Level / Arena leaderboards against 40 simulated rivals, with the gap to the next rank shown. Arena runs 5 attempts a day. Alliance Help cuts timers by max(1 min, 1%) per help. |

![Quests with red dots](docs/readme/quests.png)

## Monetization architecture (`src/monetization/`)

- **`catalog.ts`** has typed SKUs, each with a price (real money, gems or free), `Grant`s, limits and optional requirements (VIP level, tutorial done). Headline SKUs:
  - **$0.99 First Top-Up:** Mythic hero Thalassa + Mythic Relic Harpoon. Unlocks once the tutorial is done and pops automatically at that moment.
  - **Permanent Builder Drone (second build queue):** $4.99 ($2.99 intro offer when the builder is busy), or a gem rental.
  - **Supply Cards:** $4.99 Basic and $9.99 Elite. Daily gems, stamina and speed-ups, claimed each day.
  - **$19.99 Season Relic Pass:** 30 levels, free and premium tracks, two exclusive dome skins.
  - **Also:** key packs, hero shard chests, speed-ups, stamina, gem packs from $0.99 to $99.99, and the skins.
- **`vip.ts`**: VIP 1–12. Permanent build/research/train/production/attack buffs, free-finish window, extra march queues, stamina cap, auto-gather from VIP 5, idle auto-collect from VIP 4. VIP packs: free daily, $0.99 daily, $4.99 weekly (VIP 3), $99.99 Sovereign (VIP 8). 100 VIP points per USD.
- **`offers.ts`**: context-triggered pop-ups. They fire on a resource shortfall, a busy builder, a timer of 2h or more, a lost battle, empty stamina, tutorial completion or a new Obelisk tier.
  - **Price ladder:** $0.99 → $4.99 → $19.99 → $49.99 → $99.99. Non-payers start at $0.99, and payers are offered the rung above their largest purchase.
  - **Contents:** each offer is built to a value target and labelled with its computed value ("600% VALUE!"). The badge is capped at 1000%.
- **`valuation.ts`**: value badges are computed from gem-equivalent contents, never hand-typed.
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

```
src/data/          static game definitions: buildings, dome tiers/plots/skins, heroes, content, research (balance lives here)
src/core/          simulation: state, economy, actions, progress, social, grants, tick, combat, heroes, world, save
src/monetization/  catalog, offers, valuation, compliance, payments boundary, store service, VIP, season pass
src/ui/            dome scene renderer, DOM views, modals + styles (framework-free)
tools/             chroma-key CLI + core, placeholder sprite generator
assets/raw/        source sprites on #FF00FF
public/sprites/    keyed, game-ready sprites
tests/             vitest suites
docs/readme/       images used by this README (full-res captures in docs/screenshots/, not committed)
```

## Not yet built

- No backend: alliances, rivals and raids are simulated on the client.
- Payments run only through the mock provider.
- Balance numbers are first-pass. They need tuning against real retention and conversion data.
- Leaderboards, rally allies and alliance help are simulated locally.
