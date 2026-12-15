# Abysmal Dominion — Master Development Roadmap

Tracks every requirement of the **Master Development Directive** (13 Dec 2026). Updated at the end of every work
session. Nothing is marked done until it works, is wired into the game and is tested.

**Status key:** ✅ done & tested · 🟢 existed before the directive, works · 🟡 partial · 🔵 simulated (single-player
stand-in, must become real or be labelled NPC) · ❌ missing · 🎨 blocked on artwork (brief in *Required artwork*) ·
🧪 needs a real device / real server to verify

**Branch:** `dev/master-directive` (from `main` @ `4556942`). Production deploys need the owner's "push it now".

---

## Continuation instructions (read first)

1. Work on `dev/master-directive`. Rebase onto `main` if `main` moved.
2. Local checks (from `/home/claude/tooling` or your own setup):
   `npx tsc -p tsconfig.full.json` (client + tests, filter vitest / node typings), server `tsc -p tsconfig.server.json`,
   `node runtests.mjs` (local shim: **14 known shim failures** listed in *Baseline*), banned words `node tools/…` or
   `tests/sublevel.test.ts › copy`. GitHub CI (`offtherecordai/abysmal_dominion_2.0`) runs real vitest and must be green.
3. Multiplayer is tested with several accounts through `tests/fakeNakama.ts` (see `tests/multiplayer.test.ts`,
   `tests/covhelp.test.ts`). Every new server feature gets a two-account test there.
4. Next up: see **Next session** at the bottom.

---

## Phase 0 — Technical inspection & baseline ✅

### Architecture (as found)
- **Client:** TypeScript, DOM-string rendering with one delegated click handler (`src/main.ts`), painted 2.5D Dominion
  (`src/ui/painted.ts`), Trench Map as DOM layers (`src/ui/seamap.ts`), canvas battles (`src/ui/expbattle.ts`).
- **Shared core:** `src/core/*` runs identically on client (optimistic) and server (authoritative) through
  `runCommand` (`src/core/commands.ts`): every command validates its arguments; the seeded RNG lives in the save.
- **Server:** Heroic Labs **Nakama** runtime (`server/src`, ~2,200 lines): saves in Nakama storage with version-checked
  atomic writes (`transact` in `game.ts`), world registry of real domes (`sectors.ts`), Nakama groups = Covenants,
  Nakama channels = chat, leaderboards, notifications, FCM push, Stripe / Apple / Google receipt validation.
  Deployed on Hetzner with Docker (`server/update.sh`, `server/backup.sh`).
- **Saves:** single `SAVE_VERSION`, normalisation on load (`src/core/save.ts`); new state is added as optional fields
  with lazy accessors (pattern: `ops(s)`, `loops(s)`), so old saves keep loading.
- **Web:** Netlify builds the original repo `offtherecordai/abysmal-dominion` (`main`). Native: Capacitor Android/iOS.

### System inventory
| System | Status | Notes |
|---|---|---|
| Accounts, cloud saves, recovery codes | 🟢 | Nakama device auth + recovery (`server.test.ts`) |
| Real player domes on the Trench Map | 🟢 | `sectors.ts` registry, teleport validation, broadcasts |
| PvP raids / scouting on real players | 🟢 | `ad_targets/ad_scout/ad_raid`, settled on the defender's next load |
| Covenant membership (create/join/leave/leader) | 🟢 | Nakama groups; charter/flags/locks in group storage (`ad_pact_order`) |
| Covenant chat, DMs, reports, moderation | 🟢 | Nakama channels; offline sandbox shows generated chatter (now labelled NPC) |
| Covenant Help (build / research / repair assists) | ✅ real online | Was 🔵 (simulated allies). Now a server help board per Covenant (this session) |
| Covenant donations / Doctrines (Covenant research) | 🔵 | per-save, simulated teammates |
| Covenant rallies (Kraken / monsters / Hostile domes) | 🔵 | per-save; simulated members join; real rally *notifications* exist |
| Covenant territory, beacons, pylons, outposts | 🔵 | per-save; rivals simulated |
| Covenant Showdown (CvC) / Trench War (SvS) | 🔵 | totals simulated from the clock (`wars.ts`) |
| Sunken Citadel weekly battle | ✅ online real / 🔵 offline sandbox | see *Synchronized Citadel battles* |
| Covenant Surge (co-op storm event) | 🟢 | real: reinforcements and points across members' saves (`surge.ts`) |
| Abyssal Crucible PvP | 🟡 | real commanders first (`ops.ts`), simulated fill |
| Sunken Freighter Escort | 🟡 | real raids/backup online, simulated fill |
| Leaderboards | 🟢 | Nakama leaderboards (power, Magma Core, Crucible, Trial, Directive) |
| Rival commanders (offline raid list) | 🔵 | `social.ts` generated population; real list online via `ad_targets` |
| Payments (Stripe, App Store, Google Play), restore, duplicate-receipt guard | 🟢 | `purchaseService`, server `verify*`, receipts single-use |
| Anti-cheat | 🟡 | every command validated server-side, owner tools locked; per-request command cap (`MAX_COMMANDS`); no per-user rate limiting yet |
| Population / crew management | ❌ | troops only; sea-life walkers are decorative |
| Building interiors | 🟡 | one painted Dome interior; others missing 🎨 |
| Settlement events (hull damage, rescues...) | 🟡 | Thermal Breach, pressure storms, Sonar Intel exist |
| Mini-games (Navigator, Wreck Recovery, Leviathan Assault, Forgotten Civilizations, Reactor Technician, Abyssal Discovery) | ❌ | none exist |
| Hero factions, generations, presets | ❌ | 20 heroes, BioTags, Clearance Ranks, skills, gear, enhancement, mastery 🟢 |
| Biomes | 🟡 | three depth rings + Dead Zone + Citadel core; no biome art/mechanics |
| Long-term progression (state age, chapters) | 🟡 | `stateage.ts`, chapters, Magma Core tiers |
| Audio | 🟡 | one theme track + synthesised SFX; no separate ambience channel |
| Localisation | 🟡 | en/es/pt/de framework (`i18n.ts`), partial strings |
| Graphics settings / low-power mode | ✅ | Balanced / High / Battery Saver (Dec 2026) |

### Baseline tests (13 Dec 2026, before directive work)
- **GitHub CI:** green on `main` @ `4556942` (real vitest, 85 test files).
- **Local shim runner:** 14 failures, all shim gaps (missing `expect.any/objectContaining/arrayContaining`,
  `import.meta.glob`, Node `Buffer` image decoding, a path lookup): account (checklist path), avatar ×4, heroRoster,
  multiplayer › lists real players, native-payments › orphan, platform › notifications, server › account recovery ×2,
  teleport ×2, terrain. Each passes on CI.

---

## Phase 1 — Real multiplayer infrastructure (highest priority) 🟡

Principle (decision, 13 Dec): **online, no simulated person may act as a teammate or rival.** The offline sandbox
(`?offline`, tests, no-network fallback) may keep generated commanders, but every one is labelled **NPC** on screen.

| Requirement | Status | Notes / next step |
|---|---|---|
| Persistent shared world per Trench | 🟡 | one shared world + registry; Trench selector exists, per-Trench worlds not split server-side |
| Real settlements on the map | 🟢 | |
| Real Covenant memberships | 🟢 | |
| Real construction & research assistance | ✅ | server help board: timers auto-posted, Help All shaves real timers, Honor, live notify. Two-account test `tests/covhelp.test.ts` |
| Real cooperative rallies + preparation countdown | ✅ | `server/src/covrally.ts` + `src/core/covrally.ts`: rally board per Covenant, 5-min muster, members join with their own fleets (`ad_rally_join`), battle fought once at launch with every contingent (seeded by rally id), identical outcome written into every save, live notify. No simulated joiners online. Tests `tests/covrally.test.ts` (3 accounts) |
| Reinforcements | ✅ | Surge reinforcements real; **Picket fleets** (`core/picket.ts`, RPCs `ad_picket_send` / `ad_picket_end`): Covenant members station subs in each other's domes (3 per dome, size cap 1000 + 200 × Magma Core level); they fight beside the host in real raids and share losses by class; the sender recalls what is left or the host sends them home. Both saves change in one atomic write. Online Covenant tab *Picket*. Tests `tests/picket.test.ts` (core + server) |
| Coordinated fleet attacks | 🟡 | Kraken rallies, Abyssal Hunts and the Citadel battle real; one-tap rallies on Hostile outposts still offline-only |
| Shared territory ownership & construction | ✅ (structures, reserves, pins) | `server/src/covterritory.ts` (storage `covterritory`, key = group id): members' commands leave changes in the save outbox (`territory.out`); after each request the server re-checks them against the shared board (officer tier from the group + charter, reserves, spacing, Pylon chain), applies them once, refunds a contribution the board can't take, and mirrors the board (and the member's tier, `covTierReal`) onto the save. Territory tab shown online. **Leviathan Lure and Hunts are real too**: members' Bio-Cores charge the shared Lure (surplus cores refunded), an officer calls the Abyssal Hunt, the 48-hour Kraken surfaces on the board, each member's fleet strikes land on the board's Behemoth (no simulated joiners, no muster), and when a Hunt ends every member is paid once on their next sync (Covenant milestones, personal milestones by own strikes, spoils if it fell and they struck it). **Contested beacons are real**: a Covenant sees the Bastions and Pylons of every real Covenant its Warlord marked Hostile (read from their boards), defended by built-in batteries (90k / 45k, no simulated defenders); a fleet that out-powers them burns the beacon on the target's own board for 24 h (their perimeter shrinks, they are notified), salvage goes to the burner's reserves; the target's officers repair from their reserves. Tests `tests/covterritory.test.ts` |
| Covenant resource contributions & research | ✅ | `server/src/covdoctrine.ts`: donations queue XP in the save outbox, server adds it once to the Covenant's shared table and mirrors it onto every member's save (`pactDoctrines`, read by `covenantBonus`). Tests `tests/covdoctrine.test.ts` |
| Permissions & leadership roles | ✅ | Warlord + tier titles + locks real; **per-action permissions**: the Warlord sets the lowest tier (2–5) for raising/dismantling structures, Tactical Pins, calling Abyssal Hunts, repairing Pylons and registering for the Hadal War (`CovOrder.perms`, op `perm`, copied to every member's save at once); enforced by the shared rules and again on the server boards / Hadal registration. Warlord page section *Permissions*. Test in `covterritory.test.ts` |
| Diplomacy (Accords) | ✅ | real Covenants: Warlord sets Allied/Truce/Hostile per real tag (charter `accords`, group storage, copied to every member save at once); Allied blocks real raids server-side (`canRaidReal`). Test in `tests/covwar.test.ts` |
| Announcements | ✅ | chat cheers real + Warlord's pinned announcement (charter `notice`, filtered, group storage, push/live notify to members; offline command `covnotice`) |
| Shared battle reports | ✅ | share-to-chat tokens + Covenant archive (`server/src/covreports.ts`, `ad_cov_reports`, Reports tab): rallies, assaults, raids, defences, pocket fights; save cursor moves in the same transaction so nothing posts twice |
| Synchronized Citadel battles | ✅ | `server/src/citadelwar.ts` + `core/citadelreal.ts`: one board per Battle Of The Abyss (storage `citadelwar`, key `cycle:<n>`) shared by every commander. The Citadel and four Relay Towers start with their own wardens; only real Covenants' fleets fight (landing fleets and tower storms go through the save outbox `citOut` and are resolved on the server against the real garrison; what is left returns to port). Hold time, uncontested time, tower beams and the 3-hour win run on the board's clock. At the end every member of a Covenant that held it is paid by rank once, and the winner's leader is crowned Lord Abyss on every save (spectators included); Lord Abyss's daily decree goes on the board and reaches everyone. Online, the simulated rivals, allies, staged Dead Zone domes and random decrees are switched off. Tests `tests/citadelreal.test.ts` |
| Real Covenant Showdown (CvC) | ✅ | weekly war board per week: real member points, real pairing, honest "awaiting a rival" when unmatched, final totals written after the week, settlement + Warlord prestige pick from real results. Tests `tests/covwar.test.ts` |
| Online Covenant screen | ✅ | fixed: online "My Covenant" now uses the full hub (Members/Flags/Warlord/Assist/Tech/Accords/Reports) and War shows Rallies; Territory hidden online until it is real |
| Real competitive leaderboards | 🟢 | |
| Cross-Trench matchmaking | 🟡 | Covenant Showdown now matches real Covenants (first scored, first matched; `server/src/covwar.ts`); Trench-vs-Trench still simulated |
| Connection recovery & state sync | 🟢 | "Reconnecting" strip, retrying sync engine, server-authoritative state |
| Server-authoritative combat & rewards | 🟢 | commands re-run on the server; RNG seeded in save |
| Anti-cheat / validation of every command | 🟢 | per-commander rate limit (60 requests / 10 s, `RATE_MAX`), anomaly log lines for floods, mass-refused requests and Crystal jumps. Test `tests/ratelimit.test.ts` |
| NPCs clearly identified | ✅ | NPC tags on: offline chat, Crucible simulated rivals, offline leaderboards (+ note), simulated rival domes, warden ally/raider domes, field crews, simulated incoming raids, offline rally list |

## Phase 2 — Living Dominion 🟡
| Requirement | Status | Notes |
|---|---|---|
| Population, roles, assignments | ✅ | `core/crew.ts` + `core/crewstate.ts`: engineers (+1% output each), scientists (+1.5% research), divers (+2% Dredging), medics (+3 morale), security (+1% training), sub crews (+1% march), workers (+0.5% build); each capped by its building's level + 4; train a worker (alloy + rations) or reassign free |
| Housing, life support (oxygen), food, morale | ✅ | housing from Crew Quarters + Magma Core; life support from the Dome; hourly ration upkeep (Mess Hall trims it); morale (food, medics, air, crises handled) scales every crew bonus ×0.6–1.2 |
| Population growth, rescuable castaways | ✅ | +1 worker/hour with room and morale ≥55; Distress Beacon rescues add 2–4 castaways |
| Settlement events | ✅ | hull breach, sonar failure, distress beacon, damaged scout sub, reactor instability (hand-solved conduit grid, server-replayed), pressure sickness; every 3 h, max 3, never expire, never punish; dispatched crew are away from their posts meanwhile |
| Workers visibly travel | ✅ | Dome walkers now come from the crew (count ∝ crew, roles in proportion, living at their role's buildings) |
| Medical treatment | ✅ | injured crew (`crew.injured`): a raid that breaks the dome hurts 1–2 crew, and a hazard job (hull, reactor, outbreak) sometimes hurts one of the crew sent when no medic is on duty; the injured give no bonus and cost morale (−4 each, max −20); medics discharge one patient per 2 h each (one per 12 h with none). Sickbay panel in the crew modal. Nobody is hurt just for being away. Test in `crew.test.ts` |
| Power distribution | ✅ | **Power grid** (`core/powergrid.ts`): buildings draw power by level (producers 4, Academy 5, bays 3, others 2); supply from the Magma Core (18/level), Thermal Exchanger (20/level), engineers on duty (4 each) and Reactor Technician stars (2 each). Surplus overcharges the routed sector (Industry output, Research speed or Shipyard training) up to +10%, a third each when balanced; a strained grid only loses the bonus, never lowers output. Panel on the Magma Core sheet (a typical mid-game Dome shows ~+5.6%). Tests `tests/powergrid.test.ts` |
| Interactive building interiors | ❌ | needs interior paintings per building (brief below); only the Dome interior exists |
| Crew panel | ✅ | `ui/crew.ts` (Dome chip 👥 → panel: population, life support, morale reasons, upkeep, events, roles). Tests `tests/crew.test.ts` |

## Phase 3 — No boring downtime 🟡
Five ops exist (Sonar Salvage, Deep-Core Dive, Crucible, Leviathan Trial, Freighter Escort) + Depths + Roulette +
Harvest Caches. To do: audit attempt limits/energy/resets; repeatable no-premium-reward modes; 30 s–3 min activities.

## Phase 4 — Mini-games ✅
Both priority games are built, playable and server-checked (13 Dec). Pattern for every future mini-game: a deterministic
fixed-step simulation in `src/core/minigames/*` (30 Hz, integer seeds, basic arithmetic + `Math.sqrt` only, so the
Nakama JS engine replays identically), the client records only inputs, `<game>start` counts the run and fixes the
seed, `<game>run` replays the inputs on the server and awards the result; scores go to a real leaderboard (`mg_*`).

| Game | Status | Notes |
|---|---|---|
| Abyssal Navigator | ✅ | `core/minigames/navigator.ts`, `ui/minigames.ts`. Hand-piloted vertical dive: walls, stalactites, mines, vent currents, pressure pockets, branching channels (deep side richer), wreck discovery, crystals/relics/hull patches; 10 tiers; 5 rewarded runs/day + practice; first-clear chests; records; `mg_nav` board; pause/resume (button + app hidden). Bot-balanced: tier 1 6/6, tier 4 3/6 for a careful bot. Tests `tests/minigames.test.ts` |
| Leviathan Assault | ✅ | `core/minigames/assault.ts`. Steer + tap/hold to fire aimed-detonation torpedoes; armour ×0.2, flanks ×1, glowing eyes ×2.5, heart/maw ×5 after each slam; telegraphed slam / ink volley / tail sweep; 3 phases with roars; 12 encounters rotating Kraken, Leviathan, Angler (per-beast weak points matched to the art); `mg_assault` board. Aimbot wins 1–4, loses 8+ |
| Wreck Recovery | ✅ | `core/minigames/wreck.ts`: salvage sub + claw on a Verlet pendulum cable, drop/grab/haul, crates/equipment/artifacts/relics, fragile amphorae (side or hard strikes shatter), urchins fray the cable (3 = snapped), currents, chain bonus, clear bonus; 15 sites, pass mark 35%→70%; `mg_wreck` board |
| Forgotten Civilizations | ✅ | `core/minigames/ruins.ts`: delves of 3–5 chambers alternating Glyph Rings locks (concentric rings, geared links at depth, par → hidden chamber + ancient tech) and Glyph Memory seals (sequence recall, wrong stone costs a torch, 3 torches); 12 sites; 8 designed SVG glyphs over the temple-arch painting; server replays all actions; every site verified solvable |
| Reactor Technician | ✅ | `core/minigames/reactor.ts`: rotate-the-conduit power puzzles from seeded spanning trees, cracked (repair) and shielded (fixed) conduits, 30 grids 4×4→7×7, par-based stars, 6 rewarded runs/day; server replays the move list. Every grid verified solvable at par by a backtracking solver |
| Abyssal Discovery | ✅ | `core/minigames/discovery.ts`: flashlight-camera photography in 4 zones (unlock by species count), 13 species using existing painted creatures, rarity + conditions (night 00–06 UTC, Pressure Storm; computed server-side), photo quality (centre/fill/stillness → stars), Observation Catalogue with silhouettes, +0.5% production per species (permanent, `catalogueBonus` in economy), milestone chests at 3/6/9/13. More species need new creature art (brief below) |
| Sound | 🟡 | synthesised cues (`playMg` in platform/sfx.ts): pickups, hits, torpedoes, weak hits, warnings, slams, roars, win/lose, countdown |

## Phase 5 — Competitive events 🟡
| Event | Status | Notes |
|---|---|---|
| Wrath of the Kraken (co-op Covenant boss) | ✅ | `core/wrath.ts`, `server/src/wrath.ts`: weekend event; one shared Kraken per Covenant; 90-s sorties (Assault engine, server-replayed) as Striker or Warden; Wrath meter + enrage (strikers half) + wardens draining; phases follow shared hull and change attacks; contribution standings; tiered payout written into every contributor's save once; live notifications; history; calendar entry. Tests `tests/wrath.test.ts` (3 accounts) |
| Covenant Showdown (existing) | ✅ | now real-Covenant matchmaking (Phase 1) |
| The Hadal War (30–45 min, two Covenants) | ✅ | Approved (AD-4). Authoritative Nakama match `hadal` (`server/src/hadal.ts`, 2 steps/s) running `core/hadal.ts`: 9-node battlefield (2 Home Trenches, 3 Control Points, 2 Power Stations, 2 junctions, 2 Supply Tunnels), one squadron per commander (strength √power), capture, combat, respawn, station damage bonus, faster tunnels; first to 5,000 or best score at 40 min. Officers register (`ad_hadal_queue`); the next real Covenant to register is the opponent (never a simulated one; registration lapses after 2 h). Play through `ad_hadal_view` (matchSignal: enter, order, snapshot each second). On the end the match pays every commander who fought, records the result on both Covenants and notifies them. Events tab *Hadal War* + full-screen battlefield (upright on phones). **War Night** every Wednesday 18:00–24:00 UTC (calendar entry; wars started then pay ×1.5) gathers registrations; the war record lists each war's result, score, how many fought and the top three commanders. Tests `tests/hadal.test.ts` (simulation + full server war) |
| The Black Current (resource race, dynamic currents) | ✅ | `core/blackcurrent.ts`, `server/src/blackcurrent.ts`: Tue–Wed UTC; seeded current field shifts every 4 h; pockets in a band +50% yield and double points; travel ±30% with/against the current (applied to Dredging voyages); milestone ladder; weekly Trench board `bc_<week>`; rank payout once after the event; Events tab with compass + next shift; calendar. Tests `tests/blackcurrent.test.ts` |
| War of the Forgotten Empires (cross-Trench championship) | ❌ | Hadal War match infrastructure now exists; needs per-Trench worlds split server-side, then a bracket of Hadal Wars |
| Rotating original events | ✅ | Themed weeks (`core/themeweek.ts`): Salvage, Pilot, Hunt, Discovery, Delve and Engineers’ Weeks rotate every UTC Monday; the featured skill game pays ×1.5 resources and manuals on rewarded runs (never Crystals, keys or BioTags), applied identically on client and server. Pilot's Deck banner + gold card, lobby banner. Tests `tests/themeweek.test.ts` |
| Calendar, countdowns, contribution tracking, reward previews, history | 🟡 | Events hub calendar includes Kraken weekends; Kraken has contribution + previews + history; registration step not needed for Kraken (all members) |

## Phase 6 — Heroes 🟡
| Requirement | Status | Notes |
|---|---|---|
| Preserve existing heroes & progression | ✅ | untouched: BioTags, Clearance Ranks, skills, gear, enhancement, mastery |
| Four factions (Brass Dominion, Drowned Order, Tideborn, Rift Legion) | ✅ | `data/factions.ts`, `core/factions.ts`: all 20 heroes assigned by their existing titles (5 each); fleet sets (2 / 3 of a faction), counter cycle +6% attack in hero-vs-hero battles (Rift → Drowned → Brass → Tideborn → Rift), collection standing bonus for a complete faction; crests on hero cards, Factions panel, set line in the march composer. Tests `tests/factions.test.ts` |
| Team synergies, collection milestones | ✅ | via faction sets and standings |
| Equipment / formation presets | ✅ | saved fleet formations F1–F3, whole-kit gear swap, favourite heroes |
| Scheduled hero generations, new backstories, recruitment intros, cosmetics | ❌ | need new hero portraits and animation art (brief below) |
| Shared hero training | ✅ | **Sparring Deck** (`core/sparring.ts`): up to 3 heroes train together, 400 XP/h each +25% per extra partner, banked 12 h, claimed by the player; capped 3 levels below your best commander (never below Lv 5) so it is catch-up, not a Combat Manual replacement. Card on the Heroes roster. Test in `factions.test.ts` |

## Phase 7 — Combat 🟡
| Requirement | Status | Notes |
|---|---|---|
| Clear explanations of victories and defeats | ✅ | `core/debrief.ts`: every battle report now opens with a debrief (verdict, reasons from power / heroes / faction set / skills / how losses fell, up to three tips, summary stats). Tests `tests/debrief.test.ts` |
| Weak points, boss attack warnings, directional attacks, environmental hazards | ✅ (in the skill games) | Leviathan Assault and Wrath of the Kraken: weak points, telegraphed slams/volleys/sweeps, phases; Navigator: hazards |
| Formation choices / defensive formations | ✅ | **Battle stances** (`core/stance.ts`): an attack stance for every fleet sent (Assault +8% attack / −6% defence, Shield Wall +10% defence / −6% attack, Balanced) and a separate Home Dome defence stance used when a real raid lands; Balanced is the default so no fight changes unasked. Switch in the fleet composer and on the Commander's Fleet tab. Plus saved formations F1–F3 and faction sets/counters. Test in `factions.test.ts` |
| Detailed damage statistics, replays, Kill Cam | 🟢 | existing Kill Cam, timeline, Fleet Ledger + new debrief stats |
| Submarine-specific abilities, destructible obstacles, combat modifiers | ✅ (abilities) | **Squadron abilities** (`data/submarines.ts` `SUB_ABILITY`, `core/combat.ts`): the squadron a march sails with fires on set rounds: Scout Sonar Flare (rounds 1–2, −15% enemy defence), Striker Torpedo Salvo (round 2, +25% damage), Sentinel Deflector Field (rounds 2–3, 20% of incoming damage absorbed), Rally Command Beacon (rounds 4–6, +10% damage). Attacker side only, logged in `BattleReport.subFx`, played with the Art Batch 24 effect strips in the battle scene; listed in the Hull-Repair Bay. Tests `tests/subability.test.ts`. Destructible obstacles not built |
| Animation / VFX polish | 🟡 | existing battle overhaul; further polish needs VFX art |

## Phase 8 — Biomes 🟡
| Requirement | Status | Notes |
|---|---|---|
| Dynamic ocean currents | ✅ | The Black Current (Phase 5): currents change yields and travel times while it runs |
| Pressure storms | 🟢 | existing Abyssal Pressure Storm (march slow, storm bosses, Discovery storm species) |
| Six biomes (Bioluminescent Forests, Volcanic Fields, Graveyard, Midnight Rift, Lost Empire, Forbidden Depths) | ✅ (look) | `core/biomes.ts`: three fields per biome round the Citadel (Depths and Volcanic in the Abysmal Core, Rift and Empire in the Mid-Trench, Graveyard and Forests on the Outer Shelf). Each field paints its floor (soft, uneven rim), props, a swimming creature and a tappable name with a biome card; Strata Pockets of the biome's signature kind wear its deposit art. Picture only: yields, levels and times unchanged. Tests `tests/biomes.test.ts` |

## Phase 9 — Long-term progression 🟡
| Requirement | Status | Notes |
|---|---|---|
| Era schedule (Awakening → Dominion Ascension) | ✅ | `core/eras.ts`: six eras by Trench day (1 / 8 / 31 / 61 / 91 / 181), start days overridable from `liveops.json` (`eras.startDays`, validated, falls back to defaults) |
| Gradual release of content | ✅ | higher tiers of all six pilot games open era by era (caps enforced by the start commands on the server; lobbies show "day N"); current era shown on the Pilot's Deck. Tests `tests/eras.test.ts` |
| Existing chapter + state-age systems | 🟢 | kept: chapters, `STATE_STAGES` (monster levels by state day) |
| Advanced reactor tech, higher troop tiers, advanced subs, relic construction, legendary research | ❌ | content design + art; to be scheduled into the Hadal Age / Lost Empire eras |

## Phase 10 — Buildings & art 🟡
23 painted buildings, 3 appearance stages for painted ones, 9 animated dome skins ✅. Missing: intermediate modular
stages, construction/expansion animations, caustics pass.

## Phase 11 — New-player experience 🟡
| Requirement | Status | Notes |
|---|---|---|
| Opening arc (restore → rescue → recruit → pilot → slay → expand → Covenant) | ✅ | Chapters 1–2 rewritten around it: Magma Core Lv 2 (restore), rescue the castaways (the crew's first event is now a guaranteed Distress Beacon; starting crew has the two divers it needs), Chapter 1 chest recruits Orin, pilot a sub by hand (Abyssal Navigator), slay a sea beast (Leviathan Assault), Alloy Smeltery (expand), Covenant Help (co-operation). New stats `rescues`, `pilotRuns`, `beastsSlain` |
| Server-authoritative chapter gates | ✅ | `core/chapters.ts` + dispatcher check: Sonar Salvage, Crucible, Deep-Core Dive and Leviathan Trial commands refuse below their chapter on the server. Test in `tests/trenchops.test.ts` |
| Original cinematic narrative | 🟡 | chapter lore lines rewritten; a cinematic intro needs storyboard art (brief) |
| Early combat difficulty review | ✅ (Depths) | Audit (hero level needed for ≥50% win, by stage): two starting heroes 1-1…1-4 at L1–2 but the **1-5 guard needs L19** (a wall); with the Chapter 1 third hero the curve is smooth (1-5 L5, 1-7 L9, 1-8 L16, 1-10 L25). Fix: the Depths now warns before any guard fielded with fewer than three heroes and points at Quick Deploy / the Chapter 1 chest / the Relay (`showSquadHint`, test in `sublevel.test.ts`). Dive opens at Chapter 3, after this curve |
| Avoid overwhelming menus | 🟡 | existing 20-minute sale-free grace; the Pilot's Deck sits inside Depths |

## Phase 12 — Monetisation 🟡
| Item | Status |
|---|---|
| Payment architecture, receipts, restore, duplicate guard | 🟢 |
| No sales pop-up right after a lost battle | ✅ Depths-defeat Squad Boost made quiet (rail chip only) — this session |
| One sales pop-up per session, 20-min new-player grace | ✅ / 🟢 |
| Cosmetics: dome skins | ✅ 9 animated |
| Submarine skins, hero cosmetics, decorations, fleet VFX | ❌ 🎨 |
| Price review vs suggested ranges | ❌ (Starter $0.99 ✅, monthly $4.99 ✅, pass $19.99 vs suggested $9.99 — owner decision) |

## Phase 13 — UI / QoL 🟡
| Requirement | Status | Notes |
|---|---|---|
| Saved fleet formations | ✅ | three slots in the save (F1–F3, 💾 to save, tap to load, clamped to subs in port) |
| Searchable inventories | ✅ | Backpack search across every tab |
| Accessibility settings | ✅ | `platform/a11y.ts`: text size (A / A+ / A++, content areas only), reduce motion (also honours the OS setting on first run), high contrast |
| Adjustable graphics / low-power mode | ✅ | existing: Battery Saver / Balanced / High |
| Claim-all, Covenant assistance | ✅ | existing Claim All buttons; real Covenant Help (Phase 1) |
| Event dashboard & calendar, reminders | ✅ | Events hub + calendar; reminders for every event, now including Hadal War Night, the Black Current and Wrath of the Kraken; a 🔔/🔕 bell on each calendar row switches that event's reminders off or on (kept on the device; `platform/notify.ts`). Test in `schedule-sim.test.ts` |
| Equipment presets, favourite heroes | ✅ | favourites (`herofav`, ★ in roster/detail, pinned first in roster and fleet composer); whole-kit gear swap between heroes (`gearswap`); saved fleet formations F1–F3. Tests in `tests/factions.test.ts` |
| Chat translation, complete localisation | 🟡 | **Beta interface translation** (`platform/translate.ts`, tables in `platform/lang/de|es|pt.ts`, 372 phrases each, harvested from the most-seen on-screen text across every building sheet, shop tab, event tab, mini-game lobby, crew panel and settings): after each render, exact phrases (and titles, aria-labels, placeholders) are swapped; ALL-CAPS kept; names untouched. German, Spanish and Portuguese are selectable in Settings as *(beta)* and never auto-selected. Translated too: settings and notification help, event rules, Hadal War and Kraken texts, Drydock and Engineering labels, map hints, faction roles, mini-game taglines; overlays outside the main screen (lobbies, battlefield) are translated by a watcher. Still English: sentences split by bold text (rules bullets), texts with live numbers, logs and chat. Next: grow the tables screen by screen (harvest script approach), then translate descriptions. Chat translation needs a paid translation API (owner decision). Test `tests/translate.test.ts` |
| Construction prerequisites / jump to missing resources | ✅ | building sheet shows a 🔒 prerequisite line with a jump to that building (`prereqLine`); Upgrade when short opens *Get resources* (`ui/getres.ts`): per missing resource, the amount, current output, a jump to its producer, Dredge and Exchange |

## Phase 14 — Audio 🟡
| Requirement | Status | Notes |
|---|---|---|
| Atmospheric underwater ambience | ✅ | `platform/sfx.ts` ambience engine (all synthesised, original): brown-noise water bed with a breathing low-pass, the Dome's hum, bubbles, hull creaks, distant creature calls with echo; per-screen mixes (Dome / Trench / Depths) cross-fade |
| Separate music, ambience and effects volumes | ✅ | three sliders in Settings (stored per device); ambience on/off toggle; effects routed through one bus |
| Construction, reward, mini-game, sonar, combat cues | ✅ | build start metal knocks, upgrade-complete chime, existing claim/sonar/battle cues, mini-game cues |
| Original ambient music | 🟡 | existing licensed-original `theme.mp3`; a second, dramatic combat/event track is still needed (composer brief below) |
| Submarine engine effects, distinctive per-building sounds | ✅ | `playUi('launch')`: engine drone + propeller beat + bubble wash on every fleet/Dredging launch; `playBuilding(id)`: nine synthesised voices (Magma Core thrum, vent hiss, smelter anvil, kelp bubbles, bay hatch, sonar ping, Vault bolt, Bulkhead boom, quarters chime) when a building is opened. Runs without errors in the browser; the sound itself needs a listen on a real device |

## Phase 15 — Testing & launch 🟡
98 automated test files, 850 passing (the 14 known failures are test-shim gaps: `expect.any`, `objectContaining`, `glob`; unchanged since the baseline) 🟢. Full regression run after every commit this session; server bundle builds with no browser APIs. Review screenshot set delivered (session 3). Real-device, load and server-restart testing 🧪 not available in this environment.

---

## Architectural decisions
- **AD-1 (13 Dec):** Real Covenant features live in Nakama storage keyed by group id (`userId` = system user), like
  the existing charter (`covorder`). Members' saves are changed only inside `transact` (atomic, version-checked).
- **AD-2 (13 Dec):** Online, simulated Covenant mechanics are bypassed when a real group exists; offline sandbox keeps
  them, labelled NPC.
- **AD-3 (13 Dec):** Help requests are posted by the server from the save's queues after every action (no client
  "ask" call to forge); a helper's daily cap is kept in the helper's own save.
- **AD-4 (13 Dec, approved by the owner):** the Hadal War runs as a Nakama authoritative match (`registerMatch('hadal')`), reached through `nk.matchSignal` from an ordinary RPC, so clients need no realtime socket. The match is created only when two real Covenants have registered. Handler functions are top-level and named (`hadalMatch*`) because Nakama's JS runtime finds them by name; the bundle keeps those names.

## Known bugs / risks
- Original repo is 1 commit behind 2.0 `main` (test-only commit `4556942`).
- Online, Covenant help, rallies, Doctrines, Showdown, Accords, territory (structures, reserves, pins, Lure, Hunts, beacons), Picket fleets, the Hadal War and the Citadel battle are real. Still simulated online: one-tap rallies on Hostile outposts (NPC territory) and Trench-vs-Trench totals.
- No per-user server rate limiting.

## Required artwork (briefs to hand to the art team)
The complete, current brief for the art team is **`docs/ART_TEAM_PROMPT.md`** (Dec 2026: biomes, submarine ability effects, interiors, four faction heroes, intro story panels, cosmetics, Discovery species, ruins, Hadal War battlefield). The notes below are the original per-phase briefs.
- **Biomes (Phase 8):** for each of the six biomes: a seamless 1024 px seabed tile, 3 prop sprites (e.g. glowing kelp, hydrothermal chimney, wreck hull), 1 resource-node sprite and 1 biome creature sprite, all in the Trench Map's painted style.
- **Music (Phase 14):** one 2–3 minute loopable dramatic track for battles and major events (orchestral-synth, 90–100 BPM, deep brass and low strings, no vocals), delivered as 128 kbps MP3 + OGG, with full rights.
- **Hero generation 2 (Phase 6):** 4 heroes (one per faction), portrait 1024×1024 matching `hero_caspian_mako.jpg`, plus a 3-frame idle loop each for the recruitment introduction; faction crests (4, 256 px, transparent).
- **Building interiors (Phase 2):** for Magma Core, Naval Academy (Archive), Sickbay, Sub Dock, Mess Hall: portrait 1080×1920 paintings matching each exterior's palette, with 3–4 empty floor spots where crew sprites can stand.
- **Abyssal Discovery species (for catalogue growth beyond 13):** transparent PNG/WebP, 560 px wide, side view facing right, same painted style as `beast_angler` — e.g. glass squid, bioluminescent jelly bloom, gulper eel, vent tube-worm colony, ghost shark, sea-angel swarm. Each with a one-line lore note.
- **Forgotten Civilizations:** ruin chamber backgrounds (portrait 1080×1920): flooded antechamber, glyph hall, sealed vault; plus glyph tiles (8 symbols, 256 px) and an ancient mechanism prop.
- Building interiors (one per key building), 1600×1000, same painted style and lighting as `sprites/dome_interior.jpg`.
- Mini-game kits (Navigator sub sprite sheet 8 directions, cave wall pieces, hazards; Leviathan body parts with
  weak-point overlays), transparent PNG, painted, top-down 3/4 like the Trench Map.
- Biome map paintings ×6 matching `sprites/seabed/*`.
- Submarine skins, hero cosmetic variants.

## Session log
- **13 Dec 2026 (session 1):** Phase 0 inventory + baseline; roadmap created; Phase 12 Depths-defeat pop-up made
  quiet; offline chat labelled NPC; **real Covenant Help** (server board, RPCs, client, two-account tests).
- **13 Dec 2026 (session 2):** Phase 1: real rallies, shared Doctrines, rate limit + anomaly log, NPC labels everywhere,
  Warlord announcements, shared battle archive, real Showdown matchmaking + settlement, real Accords, full Covenant hub
  online (bug fix: online Covenant screen hid Assist/Tech/Rallies). Phase 4: all six mini-games (Navigator, Assault,
  Reactor Technician, Wreck Recovery, Abyssal Discovery, Forgotten Civilizations), server-replayed, with leaderboards.
  Phase 2: crew system (roles, morale, housing, life support, food, growth, settlement events, walkers from the crew).
  Phase 5: Wrath of the Kraken. Phase 6: factions. Phase 14: ambience + volumes. Tests: 92 files, 829+ passing; the
  14 baseline shim failures unchanged.

### Session 3 (Dec 13, 2026)
Battle debrief on every report (Phase 7) · favourite heroes + whole-kit gear swap (13) · submarine engine launch cue +
per-building voices (14) · Depths early-difficulty audit + guard-stage squad hint (11) · prerequisite jumps + Get
resources sheet (13) · themed weekly rotation for the skill games (5) · **Picket fleets**, real Covenant dome
reinforcement in raids (1) · injured crew and Sickbay healing (2) · shared Covenant territory board (1) · **the Hadal War** (5, AD-4) · real Lure, Hunts and contested beacons (1) · Sparring Deck (6) · **synchronized Citadel battle** (1) · power grid (2) · leadership permissions (1) · per-event reminders (13) · beta interface translation de/es/pt (13) · battle stances (7). Commits f5ddb8c … caaa281 on `dev/master-directive`.

### Session 4 (Dec 13, 2026): Art Batch 24 integrated
All nine sections of the art brief are in the game (`tools/import-art-batch.py` converts the delivery to WebP):
six **biomes** on the Trench Map (8) · **squadron abilities** in battle (7) · painted **building interiors** on
Inspect, with crew on the floor plates, and on the Drydock / Hull-Repair Bay / Naval Academy headers (10) · four
**faction champion heroes** with idle loops and painted faction crests (6; champions do not count toward the
collection standing, so nobody loses a bonus) · the illustrated **opening story**, 8 panels (11) · **fleet
cosmetics** for Crystals: three fleet skins, three wakes, six Home Dome decorations (`core/fleetlook.ts`, commands
`lookbuy` / `lookuse`) (12) · six new **Discovery species** (19 in all) · painted **ruins** chambers, glyph stones and ring
mechanism · the **Hadal War** battlefield and markers. Held back: the four alternate hero outfits (the art team
marked them as not faithful to the heroes). Review notes for the art team: `docs/ART_BATCH_24_REVIEW.md`.

### Session 6 (Dec 14-15, 2026): bug-fix pass, in-place map combat, Covenant overhaul, The Creator's Citadel
- Picket Fleets: sail with an arrival time (defend once arrived), a send is trimmed to the host's room, clear refusals;
  the generic "Server error" is replaced by a message with a reference that matches the server log line; work after a
  committed write can no longer turn it into an error. The live log of the original failure was not available here.
- Screens patch in place (src/ui/morph.ts) instead of being re-created on every render: no HUD/overlay flashes, scroll
  and sideways tab positions kept. Map alert chips anchored top-right; Citadel herald kept on screen; no text
  selection on game UI; O2 overflow explained; -1h shows the Hydro-Accelerators left; toasts deduped and kept off the
  chat bar; city camera may pan past the painting's edges (blurred floor beyond).
- Hunts, rallies and pocket contests play in place on the map: no camera move, no panel, several at once, culled off
  screen, continue in the background; result notice with Report. Monsters idle and strike by body plan.
- Covenant: compact header, dashboard replaces the tab row, Settings with a confirmed Leave (Warlord names an heir,
  server-enforced), gifts open for real Covenant members, charges explained, lock notice layout fixed (CSS collision).
- The Creator's Citadel: see docs/COSMETIC_GUIDELINES.md. Needs CREATOR_USER_ID in the server .env.

### Session 5c (Dec 14, 2026): biome visual integration
- Biomes are irregular regions now, not discs: each field's floor spreads 1.55-1.8x its old radius (2.4-3.2x the
  area) along a domain-warped outline drawn out along its ring, fades over a wide, uneven margin with plain floor
  showing through, and tints the surrounding seabed toward its palette (forest teal/violet, rift navy, depths crimson,
  empire gold, graveyard rust, volcanic basalt with an orange rim). Game geometry (`BIOME_FIELDS`, `biomeAt`,
  `pocketBiome`) is unchanged: which pockets wear biome art, yields and coordinates are as before.
- Ground detail per biome, baked into the floor: jagged glowing fissures (rift cyan, volcanic molten, depths red),
  paved roads with golden engraved edges (empire), spores (forests), rusted debris (graveyard).
- Props: denser, mostly smaller, varied in size and facing, thinning toward the edge; a couple of larger set pieces
  in each heart. Each sprite is pre-lit once (oval cut-out, plinth corners removed, slightly darker and graded to its
  biome) and stands on a soft contact shadow, with a light pool under the luminous biomes' props. Ambient creatures
  are smaller and dimmer, so the Sea Monsters, pockets and domes you can tap stand out.
- Performance: the seafloor is cached in world-anchored chunks (384 px, five detail levels, 9 MP cap, LRU); a repaint
  copies chunks. Mid-gesture, missing chunks are borrowed from another level and painted sharp after. Headless
  Chrome at 4x CPU slowdown, paired runs against the previous build: pinch 24-31 fps vs 17-29, pan level.

### Session 5b (Dec 14, 2026): battles play out on the Trench Map
- Solo hunts, rallies on a Sea Monster and Strata Pocket contests no longer cut to the battle scene. The camera frames
  both sides and every round of the real combat report plays on the map: HP bars for both sides, torpedo volleys and
  the target's return fire with damage numbers, hero skill call-outs, squadron abilities, then the target sinks (or the
  squad breaks off) and a result card shows damage, rounds, subs to the Medbay or sunk, and the loot.
- 1x/2x speed (remembered), Skip, Full report (opens the existing report view) and Continue.
- A contest keeps the rival's submarine on the berth for the whole fight, even if your squad is already home.
- Still on the battle scene: replays from Reports, dome raids and the other report kinds.

### Session 5 (Dec 14, 2026): Trench Map camera and performance fix
- **Root cause of the snap-back bug:** the map's tap handler rewrote the map's own action to "select spot X,Y" so the
  app could open the spot's card, and never gave it back. After a tap on anything else on the map (first seen with the
  new biome names), every later tap selected that same spot, and the card's "keep the selection clear of the card"
  glide pulled the camera back there each time. Fix: `handOff()` in `ui/seamap.ts` (one-off, restored after the click),
  taps on elements with their own action never select the seabed, and a selection made by tapping the map never moves
  the camera (navigation actions still do). Taps are measured against the camera exactly as drawn (`tapWorld`).
- **Performance** (measured, headless Chrome, 412×860 at 2×, 4× CPU slowdown): the 18 biome creatures and names are now
  culled with the other pins (they kept 52 compositor layers animating across the whole world); label decluttering no
  longer lays out every label on every frame of a pan; pinch reads the map's box once per gesture; the Sonar bar
  watches the HUD with a ResizeObserver instead of forcing a page layout every 3 s; the floor stretches further
  mid-pinch before repainting (sharp repaint when the fingers rest); biome floors paint with a cached soft mask
  (2 fills per field instead of 16).

## Next session
Work on `dev/master-directive`; do not deploy until the user says "push it now". Deploy steps, live tests and rollback: **`DEPLOY_CHECKLIST.md`**. Before deploying, the user must
update the Hetzner server (new RPCs: `ad_help_list`, `ad_help_all`, `ad_rally_list`, `ad_rally_join`,
`ad_cov_reports`, `ad_picket_send`, `ad_picket_end`, `ad_hadal_status`, `ad_hadal_queue`, `ad_hadal_view`, plus the match module `hadal`; leaderboards `mg_nav`, `mg_assault`, `mg_wreck` are created at
start-up, `bc_<week>` on first write; new storage collections `covhelp`, `covrally`, `covdoctrine`, `covreports`,
`covwar`, `covwrath`, `covterritory`, `hadalwar`, `citadelwar`), and create the store products `ad_chain_1/3/5`, `ad_auto_pass`, `ad_offer_2_99`, `ad_offer_9_99`.

Continue in this order:
1. **Shared territory** is fully real online (structures, reserves, pins, Lure, Hunts, contested beacons).
2. **Trench-vs-Trench real totals** (needs per-Trench worlds split server-side first). The Citadel battle is now real (session 3); next for it: Citadel cabinet titles shared between real members, and a live test on Hetzner during a Sunday battle.
3. **The Hadal War** — built, with War Night and war record. Next: a live test on the Hetzner server with two real Covenants.
4. Art Batch 24 is in (see below); its held and draft pieces are listed in `docs/ART_BATCH_24_REVIEW.md`. Trench-vs-Trench waits until there is more than one server/state (owner, 13 Dec).
5. Localisation: beta interface translation exists (de/es/pt, 372 phrases); next: template phrases with live numbers, and rules bullets rewritten so they translate as whole sentences; chat translation needs a paid translation API (owner decision).
6. Owner decisions pending: season pass price ($19.99 vs suggested $9.99).
7. Art briefs in *Required artwork* (biomes, interiors, hero generation 2, cinematic intro, combat music track).
