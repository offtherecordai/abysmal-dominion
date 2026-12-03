# Abysmal Dominion

A 4X / SLG strategy game set on a sunken abyssal trench floor. At its centre is the brass-and-sandstone
**Abyssal Relic Obelisk** thermal reactor, ringed by pressurised glass-and-brass habitat domes, submersible
docks and ancient carved stone ruins.

This is a standalone project. It shares no code or history with any other repository.

![Dominion](docs/readme/dominion.png)

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173  (?fresh = new game, ?speed=60 = fast clock)
npm test             # 23 unit tests: economy, combat, store, heroes, chroma key
npm run build        # typecheck + production bundle → dist/
npm run sprites      # re-key assets/raw/*.png (#FF00FF) → public/sprites/*.png
```

The dev clock (×1 / ×60 / ×600 / +1h) shows in dev builds only. Add `?dev` to show it in a production build.

## Core loop

| System | Where | Summary |
|---|---|---|
| **Resources** | `src/data/resources.ts` | Obsidian / Coral-Crete, Vent-Gas / Bitumen, Kelp & Pearl Rations, Orichalcum / Brass Alloy, plus premium Tide Gems. Rations are shown net of troop upkeep. Storage caps come from the Obelisk, the Vault and research. |
| **Base building** | `src/data/buildings.ts`, `core/actions.ts` | 12 structures with exponential cost and time curves. Each one is capped by the Obelisk level and has its own prerequisites. Builder queue: 1 free slot, 2nd slot through the store. |
| **Research** | `src/data/research.ts` | Tide Archive tree with Economy, Military and Expedition branches (production, build/research/train speed, attack/defense/HP, storage, march capacity). |
| **Troops** | `src/data/troops.ts` | Diving-Suit Ironclads (frontline), Harpoon & Pulse Riflemen (ranged), Mini-Sub / Relic Sappers (flankers). 5 tiers unlock with Barracks level. Wounded troops go to the infirmary. |
| **Combat** | `src/core/combat.ts` | Seeded, deterministic volley simulation. Counter triangle (+50% damage): Ironclad > Sapper > Rifleman > Ironclad. Targeting rules: Riflemen shoot the front line, Sappers flank past Ironclads to the back line. |
| **Heroes** | `src/data/heroes.ts`, `core/heroes.ts` | 6 heroes (rare/epic/legendary). Abyss Key recruitment with published rates and legendary pity at 40. Duplicates turn into shards. Stars 1–6, level caps tied to stars, 3 relic gear slots (helm, harpoon, sigil). Each hero buffs a specialty class and gives an army-wide aura. |
| **PvE** | `src/data/pve.ts` | 5 expeditions against abyssal beasts and stone guardians. Rewards: resources, shards, keys and season-pass XP. |
| **World / alliance** | `src/core/world.ts`, `core/tick.ts` | 9×9 trench map with thermal vents, ruins, rival strongholds and the Central Sanctum (opens once you hold 3 sites). Held tiles pay hourly income. Rival alliances raid your weakest holding every 15 minutes. |
| **Timers** | `src/core/tick.ts` | `advance(state, now)` resolves every queue and march in time order, with production accrued between events. Also handles offline progress. |
| **Saves** | `src/core/save.ts` | Versioned JSON behind a `SaveStore` interface (localStorage today, cloud saves later). |

## Monetization architecture (`src/monetization/`)

- **`catalog.ts`**: 21 SKUs. Each one has a price (real money or gems), a list of typed `Grant`s and an optional purchase limit (lifetime, daily, weekly or per season). Platform product IDs map onto `sku`, so game logic never depends on the platform.
- **`payments.ts`**: `PaymentProvider` (swap in StoreKit, Play Billing, Steam or Stripe) and `ReceiptValidator` (server verification hook). `MockPaymentProvider` ships for development.
- **`store.ts`**: `StoreService.purchase()` handles limits, gem spend or provider charge, receipt validation, grants applied together, purchase records and VIP points. `onEvent` is the analytics hook.
- **Hooks in place:**
  - VIP tiers 0–10 (`vip.ts`): speed and production bonuses, free-finish window, daily gems, extra march slots.
  - Second builder queue: 30 days, permanent, or a 2-day rental for gems.
  - Monthly Supply Card: 300 gems up front, then 100 gems and a 15-minute speed-up each day for 30 days.
  - Season pass (`seasonPass.ts`): 30 levels with free and premium tracks. The Elite tier adds 10 levels.
  - Hero key and shard packs.
  - Speed-up bundles, gem packs, resource refills and a one-time starter pack.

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
- The current sprites are **placeholders** generated by `tools/generate-placeholder-sprites.mjs` (SVG → Chromium → PNG on magenta). Drop final art into `assets/raw/` with the same file names and run `npm run sprites`.

![Chroma key before/after](docs/readme/chroma-key.png)

## Layout

```
src/data/          static game definitions (balance lives here)
src/core/          simulation: state, economy, actions, tick, combat, heroes, world, save
src/monetization/  catalog, payments boundary, store service, VIP, season pass
src/ui/            DOM views + styles (framework-free)
tools/             chroma-key CLI + core, placeholder sprite generator
assets/raw/        source sprites on #FF00FF
public/sprites/    keyed, game-ready sprites
tests/             vitest suites
docs/readme/       images used by this README (full-res captures in docs/screenshots/, not committed)
```

## Not yet built

- No backend: alliances, rivals and raids are simulated on the client.
- Payments run only through the mock provider.
- Balance numbers are first-pass.
