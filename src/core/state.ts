import { newSublevel, type SublevelState } from './expstate';
import type { MaterialId } from '../data/materials';
import { newOps, type OpsState } from './ops/state';
import { newSystems, type SystemsState } from './systems/state';
import type { MonsterPop } from './spawns';
import type { CitadelState } from './reign';
import type { BuildingId } from '../data/buildings';
import { PLOTS } from '../data/dome';
import { RESEARCH } from '../data/research';
import type { GearItem, GearPiece, GearSlot } from '../data/heroes';
import { emptySquad, type Squad } from '../data/troops';
import type { FullResourceBag } from '../data/resources';
import type { StatKey } from '../data/content';
import { DEFAULT_COMPLIANCE, type ComplianceConfig } from '../monetization/compliance';
import type { Grant } from '../monetization/catalog';
import { createWorld, type WorldState } from './world';
import { GRID } from './mapgeo';
import type { ResourceId } from '../data/resources';
import { newCovenant, newGather, newTerritory } from './fresh';
import type { BattleReport } from './combat';
import type { IntelState } from './intel';
import type { CovenantState, GatherState, TerritoryState } from './fresh';
import type { BadgeId, CovOrder, TeamKey } from './covorder';
import type { SonarState } from './sonar';
import type { DrydockState } from './drydock';
import type { ResupplyCrate } from './catchup';
import type { LoopsState } from './loopstate';
import type { CombatReport } from './reports';
import type { VeilKind, VeilTier } from './veil';
import type { WardenState } from './warden';
import type { FleetLook } from './fleetlook';
import type { StormState } from './storm';

export const SAVE_VERSION = 3;
export const PERMANENT = 8.64e15;
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MIN = 60_000;
/** Every new commander starts under a Newcomer Ghost Veil for this many days. */
export const NEWCOMER_VEIL_DAYS = 3;
export type ResourceBagLite = Partial<Record<ResourceId, number>>;

export type QueueKind = 'build' | 'research' | 'train' | 'repair';
export interface QueueItem {
  id: string; kind: QueueKind;
  /** plot id (build) · research id · troop class */
  target: string;
  /** building being constructed (build only) */
  building?: BuildingId;
  amount: number; startAt: number; endAt: number;
  helpsReceived?: number; helpRequested?: boolean;
  /** Repair only: the damaged subs in the bay. */
  squad?: Squad;
}

/**
 * One hero. `signatures` holds the hero's own BioTags; `stars` is the Clearance Rank (0 = not recruited, 1-5 = Rank I-V)
 * and `step` the promotions done (0-25, five sub-tiers per Rank).
 */
export interface HeroState { id: string; stars: number; step: number; level: number; xp: number; signatures: number; skills: [number, number, number]; gear: Partial<Record<GearSlot, GearPiece>> }
/** Blank BioTags, by hero grade: each turns into one BioTag of any hero of that grade. */
export interface BlankTags { rare: number; epic: number; mythic: number }
export interface PlotState { building: BuildingId | null; level: number }

export interface March {
  /** 'player' = simulated rival; 'realplayer' = another account on the game server (id = their user id). */
  id: string; target: { type: 'monster' | 'tile' | 'player' | 'realplayer' | 'intel' | 'node' | 'dome' | 'lure' | 'beacon'; id: string }; squad: Squad;
  /** For a hunt or rally: which monster on the map (MonsterSpawn id) the fleet sails at. */
  spawn?: string;
  /** That monster's level when the fleet set out (core/stateage.ts): the battle is fought against it at this level. */
  lv?: number;
  /** Lead hero (heroIds[0]); kept for older saves and the game server. */
  heroId: string | null;
  /** Up to three heroes sailing with the fleet, lead first. */
  heroIds?: string[];
  allies?: number; departAt: number; arriveAt: number; returnAt: number; resolved: boolean; loot?: Grant[];
  /** The fleet stays at its target until this time (dredging), then sails home. */
  holdUntil?: number;
  /** Dredging: the pocket, the resource and how much the cargo holds will bring home. */
  gather?: { nodeId: string; res: ResourceId; amount: number };
  /** Trench Kraken rally: the 5-minute join window, then the launch (departAt = launchAt). */
  rally?: { leader: string; you: boolean; startAt: number; launchAt: number; joiners: { name: string; power: number; at: number }[]; /** A real Covenant rally (core/covrally.ts): its id on the server's rally board. */ realId?: string };
  /** A real rally's shared battle, written by the game server into every participant's save (core/covrally.ts). */
  rallyOutcome?: import('./covrally').RallyOutcome;
  /** Real raids only: shared id on both players' saves, and the defender's display name. */
  raidId?: string; targetName?: string;
  /** A Guard Fleet standing watch over a smaller dome, or a strike on an Abyssal Predator (core/warden.ts). */
  guard?: { domeId: string; mode: 'guard' | 'strike'; at?: { x: number; y: number } };
  /** Recalled while sailing out: when it turned round and how far along the outward leg it was (0..1). */
  recall?: { at: number; k: number };
}

/** A raid by a real player that is on its way to this dome (server mode). */
export interface RealIncoming { raidId: string; attackerId: string; attackerName: string; troops: number; arriveAt: number; /** The attacker's Covenant tag, for the sonar alert. */ attackerTag?: string;
  /** Where the attacker's dome stood at launch (the red march path starts there), when the raid set sail, and its fleet. */
  from?: { X: number; Y: number }; departAt?: number; squad?: Squad }

export interface ActiveOffer {
  id: string; trigger: OfferTrigger; title: string; subtitle: string; usd: number; grants: Grant[];
  valuePct: number; createdAt: number; expiresAt: number; purchased: boolean;
}
/** Crystals a Supply Card pays at purchase and on each daily claim: the store shows the running total. */
export const CARD_UPFRONT = { basic: 300, elite: 980 } as const;
export const CARD_DAILY = { basic: 100, elite: 300 } as const;
export type OfferTrigger = 'resource_shortfall' | 'long_timer' | 'battle_lost' | 'magmacore_tier' | 'tutorial_done' | 'builder_busy' | 'stamina_empty' | 'chapter_done' | 'leviathan_down' | 'depths_lost' | 'hero_apex' | 'core_milestone';

export interface PvpState {
  /**
   * Ghost Veil (core/veil.ts): when the active veil fades (0 or a past time = none), what raised it, and
   * when a new one may be raised after a shatter.
   */
  veilUntil: number; veilKind: VeilKind | null; veilCooldownUntil: number;
  scouted: Record<string, number>;
  /** Last time each target was raided by you (their loot refills over 6h). */
  raidedAt: Record<string, number>;
  nextIncomingAt: number;
  incoming: { attacker: string; pact: string; squad: Squad; tier: number; arriveAt: number; /** The attacker's total power, for the anti-bully loot rule. */ power?: number; /** A Covenant Rally: a heavier fleet, flagged red-and-amber on the sonar. */ rally?: boolean } | null;
  history: { at: number; dir: 'out' | 'in'; name: string; won: boolean; loot: ResourceBagLite; real?: boolean; veil?: boolean }[];
  wins: number;
  /** Server mode: raids launched by real players against this dome. */
  realIncoming?: RealIncoming[];
}

export function newPvp(now: number): PvpState {
  return { veilUntil: now + NEWCOMER_VEIL_DAYS * DAY, veilKind: 'newcomer', veilCooldownUntil: 0, scouted: {}, raidedAt: {}, nextIncomingAt: now + NEWCOMER_VEIL_DAYS * DAY + 4 * HOUR, incoming: null, history: [], wins: 0 };
}

/**
 * Thermal Breach (core/breach.ts): the burn a lost Dome Siege defense leaves on your dome, and the forced
 * teleport that follows when the hull gives out.
 */
/** Another commander's dome, as the game server publishes it. */
export interface SectorDome { id: string; name: string; tag: string; X: number; Y: number; /** This dome wears The Creator's Citadel (set by the server only). */ creator?: boolean }
export interface BreachState {
  /** The burn window. The breach is active while `until` is ahead of the clock; `attacker` lit it. */
  startedAt: number; until: number; attacker: string;
  /** When the dome was last force-teleported: fleets that sailed for the old coordinate before this find empty water. */
  movedAt: number;
  /** The forced-teleport system notice, kept until the commander acknowledges it. */
  notice: { at: number; from: { X: number; Y: number }; to: { X: number; Y: number }; place: string } | null;
}
export const newBreach = (): BreachState => ({ startedAt: 0, until: 0, attacker: '', movedAt: 0, notice: null });

export interface PurchaseRecord { sku: string; at: number; receiptId: string; provider: string; usd: number }

export interface GameState {
  /** Last surge announcement logged (dedupe). */
  surgeLogKey?: string;
  /** Server mode: the real Covenant this commander belongs to (the field name is part of the save format). */
  pact?: { id: string; name: string; tag: string } | null;
  /** Server mode: the real Covenant's shared Doctrine levels, mirrored by the game server (server/src/covdoctrine.ts). */
  pactDoctrines?: Partial<Record<import('../data/covenant').DoctrineId, { level: number; xp: number }>>;
  /** Server mode: this week's real Covenant Showdown as the server's war board stands (server/src/covwar.ts):
   *  your Covenant's real total, the matched real rival's (none while unmatched), and whether the week is final. */
  cvcReal?: { week: number; ours: number; theirs: number; foe: { tag: string; name: string } | null; final?: boolean; at: number; posted: number };
  /** Server mode: battle reports up to this time have gone to the Covenant's shared archive (server/src/covreports.ts). */
  covReportAt?: number;
  /** Server mode: this commander's action-request rate window (server/src/game.ts). */
  rate?: { at: number; n: number };
  /** Server mode: donations made here and not yet added to the Covenant's shared Doctrines (the server drains it). */
  pactDonated?: { id: string; doctrine: import('../data/covenant').DoctrineId; xp: number }[];
  /** Server mode: the badges the Warlord gave you, the lock switches and tier titles of your real Covenant (copied by the server). */
  covBadges?: BadgeId[]; covOrder?: CovOrder | null;
  /** Your lifetime share of the Covenant team scores, and (server mode) how much of it the server has credited. */
  covTeam?: Partial<Record<TeamKey, number>>; covTeamSent?: Partial<Record<TeamKey, number>>;
  /** Server mode: Battle Of The Abyss #1 finishes waiting to be credited to the real Covenant. */
  cvcWins?: string[];
  /** Your portrait: a built-in one (`p:<id>`) or `custom` (core/avatar.ts). */
  avatar?: string;
  /** An uploaded avatar (a small WebP data URL), its review status, the portrait shown meanwhile and the upload time. */
  avatarImg?: string; avatarStatus?: 'pending' | 'ok' | 'rejected'; avatarPortrait?: string; avatarAt?: number;
  /** Server mode: user ids whose chat messages are hidden. */
  blocked?: string[];
  version: number; createdAt: number; now: number; rngSeed: number; commander: string;
  /** The name on the dome's nameplate (Trench Map pin, reports, profile). */
  domeName: string;
  /** Nameplate / Badge Frames: the ones unlocked, and the one worn (data/cosmetics.ts). */
  badges: { owned: string[]; equipped: string };
  /**
   * The game's owner. Offline it is set by the hidden unlock (utils/devEnforcer.ts); on the game server only the
   * server sets it, from its own list of owner accounts, so no client can claim it.
   */
  isDeveloperOwner?: boolean;
  /** The game's creator (stamped by the server from CREATOR_USER_ID on every request; never stored truth). core/creator.ts */
  isCreator?: boolean;
  /** Owner tools: the Enforcer Overdrive combat preset. */
  enforcer?: { overdrive: boolean; /** Free Shop Packs: Shop buys are claimed for $0 (owner only; enforcer.ts). */ freePacks?: boolean };
  /** Anti-bully state: predator strikes, rogue commanders, and the smaller domes and predators on the map (core/warden.ts). */
  warden: WardenState;
  /** Dome teleport items in the inventory (core/citadel.ts). */
  teleports: { random: number; exact: number };
  /**
   * Online only: other commanders' domes, stamped by the game server on every sync. `domes` are the ones near
   * your dome (drawn on the Trench Map); `taken` is every occupied coordinate, present only while the server
   * validates a teleport.
   */
  sector?: { at: number; domes: SectorDome[]; taken?: [number, number][]; /** Every other commander's name key, present only while the server runs a rename. */ names?: string[] };
  resources: FullResourceBag; crystals: number; stamina: number;
  /**
   * Searchlight Charge (like stamina: +1 every 5 minutes up to the cap; items may push it past the cap),
   * Small Battery Cells (+30) and Heavy Battery Packs (+100), and today's Instant Crystal Refills.
   */
  charge: number; batteryCells: number; batteryPacks: number; chargeRefills: { day: number; count: number };
  /** Sonar Radar Intel contacts and the Radar Array level (core/intel.ts). */
  intel: IntelState;
  plots: Record<string, PlotState>;
  research: Record<string, number>;
  troops: Squad; wounded: Squad;
  queues: { build: QueueItem[]; research: QueueItem | null; train: QueueItem | null; repair: QueueItem | null };
  builderDroneUntil: number;
  /** March Packs bought from the Shop: each is one permanent extra march queue (0 to 3; core/actions.ts marchSlots). */
  marchPacks?: number;
  heroes: Record<string, HeroState>;
  silverKeys: number; goldKeys: number; /** Retired: moved into Standard Blank BioTags on load. */ universalSignatures: number; blankTags: BlankTags; skillManuals: number; relicEssence: number;
  /** Hero XP items (100 XP each). */
  combatManuals: number;
  /** Unequipped gear pieces. */
  armory: GearItem[];
  pity: { silverEpic: number; goldMythic: number };
  acceleratorMinutes: number;
  /** Crafting materials by id (data/materials.ts). */
  materials: Partial<Record<MaterialId, number>>;
  /** Ghost Veil consumables in the inventory, by duration tier (core/veil.ts). */
  veils: Record<VeilTier, number>;
  prestigePoints: number;
  thermal: { integrity: number; gasOut: boolean };
  /** Thermal Breach: the burn after a lost defense, and the forced teleport when the hull reaches 0. */
  breach: BreachState;
  stats: Record<StatKey, number>;
  /** Snapshot of stats at the start of the current day (daily quest progress = stats - dailyBase). */
  daily: { day: number; base: Record<StatKey, number>; claimed: string[]; milestonesClaimed: number[] };
  quests: { chapter: number; claimed: string[] };
  login: { streak: number; lastClaimDay: number; /** Day a missed day was last forgiven (once every 7 days). */ graceDay?: number; /** Day the 7-Day "Earn It" bonus was last claimed. */ bonusDay?: number };
  /** Always-live events' scores this 3-day round (core/liveops.ts). */
  live?: import('./liveops').LiveState;
  /** Commander Rank's daily freebies (core/cmdrank.ts). */
  cmdRank?: import('./cmdrank').CmdRankState;
  chests: { supplyReadyAt: number; beaconDay: number };
  bounties: { done: string[] };
  events: { points: Record<string, number>; claimed: Record<string, number[]> };
  /** Sub-Level Push: depth strata progress, the 5-hero formation, the Idle Salvage Pod and Depth Milestones (core/sublevel.ts). */
  sublevel: SublevelState;
  /** Trench Ops side-modes: Crucible, Deep-Core Dive, Sonar Salvage, Leviathan Trial (core/ops/). */
  ops: OpsState;
  /** Command Programs: the storm defense, Symbionts, Pressure Rig, Trench Directive, Observation Vault (core/systems/). */
  systems: SystemsState;
  crucible: { rating: number; day: number; attempts: number };
  tutorial: { step: number; done: boolean };
  introSeen: boolean;
  /** Live-ops compensation/mail ids already claimed. */
  mailClaimed: string[];
  /** Personal mail from the game server (leaderboard payouts), claimed like live-ops mail. */
  inbox?: { id: string; title: string; body: string; grants: Grant[]; until: string }[];
  monthlyCards: Record<'basic' | 'elite', { until: number; lastClaimDay: number; /** Crystals this card has paid out so far (the store's running total). */ collected?: number }>;
  /** Covenant Showdown and Trench vs Trench progress (core/wars.ts). */
  wars?: import('./wars').WarsState;
  /** The Trench (server) this commander plays on (Settings → Trench). */
  trench?: number;
  /** Timed free Relay scans: when the last free Standard (silver) and Elite (gold) Signal was used. */
  relayFree?: { silver: number; gold: number };
  seasonPass: { season: number; startedAt: number; /** The Abyssal Pass season's end (set on first look for older saves). */ endsAt?: number; xp: number; premium: boolean; claimedFree: number[]; claimedPremium: number[] };
  skins: { owned: string[]; equipped: string };
  /** Fleet cosmetics bought with Crystals: fleet skin, wake and Home Dome decorations (core/fleetlook.ts). */
  fleetLook?: FleetLook;
  offers: ActiveOffer[];
  offerLog: Partial<Record<OfferTrigger, number>>;
  /** Days played, as offsets from the sign-up day (core/metrics.ts): the source of the retention numbers. */
  activeDays?: number[];
  popups: { day: number; count: number; lastAt: number; queue: string[] };
  seenTier: number;
  purchases: PurchaseRecord[];
  purchaseCounters: Record<string, { count: number; windowStart: number }>;
  totalSpendUsd: number;
  compliance: ComplianceConfig;
  world: WorldState;
  marches: March[];
  /** Harvestable Kelp Groves, Gas Vents and Ore Veins on the Trench Map. */
  gather: GatherState;
  /** The live Leviathan / Kraken population on the Trench Map (seeded on first tick). */
  monsters?: MonsterPop;
  /** Your assaults on rival domes: when, and whether the dome was breached (drives the thermal-breach visuals). */
  sieges?: Record<string, { at: number; breached: boolean }>;
  /** The Sunken Citadel: the running Battle Of The Abyss and the reigning Lord Abyss (core/citadel.ts). */
  citadel?: CitadelState;
  /** Abyssal Pressure Storm: Core Fuel Cells, Core Overdrive and this storm's score (core/storm.ts). */
  storm?: StormState;
  /** The offline Covenant (server mode keeps the real one in `pact`). */
  covenant: CovenantState;
  /** The Quartermaster's shelf for the day: redraws used and the slots already bought (core/dailystock.ts). */
  stock?: { day: number; rolls: number; bought: number[] };
  /** Covenant territory on the Trench Map: Bastion, Sonar Pylons, Leviathan Lure, Accords and Tactical Pins (core/territory.ts). */
  territory: TerritoryState;
  /** The Trench Map grid this save's positions are measured on (600 since Dec 2026; missing means the old 300). */
  mapGrid?: number;
  /** Perimeter Sonar: Covenant Tether Support called against hostile locks (core/sonar.ts). */
  sonar?: SonarState;
  /** Drydock & Hull-Repair Bay: submarine squadrons under refit (core/drydock.ts). */
  drydock?: DrydockState;
  /** Stratum & Dome Milestones already claimed (core/catchup.ts). */
  milestones?: { claimed: string[] };
  /** When the commander last did anything (every command stamps it); a return after 24 h packs a Re-Supply Crate. */
  lastActiveAt?: number;
  resupply?: ResupplyCrate | null;
  /** The Dome's engagement loops: Harvest Caches, Abyssal Roulette, the Auto-Dredge Pass, Covenant Pack Gifts (core/loopstate.ts). */
  loops?: LoopsState;
  /** The Black Current event: this week's points, milestones claimed, what the server has posted, rank paid (core/blackcurrent.ts). */
  blackCurrent?: import('./blackcurrent').BcState;
  /** Saved fleet formations (march composer): heroes and sub counts, three slots. */
  formations?: ({ heroes: string[]; squad: Squad } | null)[];
  /** Favourite heroes (pinned first in the roster and the fleet composer). */
  favHeroes?: string[];
  /** A server Covenant member's Battle Of The Abyss actions waiting for the game server (server/src/citadelwar.ts). */
  citOut?: { id: string; kind: 'assault' | 'relay' | 'decree'; squad?: Squad; mods?: import('./combat').ArmyModifiers; i?: number; decree?: string }[];
  /** Battle stances (core/stance.ts): every fleet you send, and your Home Dome's defence. */
  atkStance?: 'balanced' | 'assault' | 'shield'; defStance?: 'balanced' | 'assault' | 'shield';
  /** Where the power grid's surplus goes (core/powergrid.ts). */
  gridRoute?: 'balanced' | 'industry' | 'research' | 'shipyard';
  /** Shared hero training (core/sparring.ts). */
  sparring?: { heroes: string[]; since: number };
  /** A server Covenant member's tier (5 = Warlord), mirrored by the game server; offline tiers live in `covenant`. */
  covTierReal?: number;
  /** Pickets other Covenant members have stationed in this dome (core/picket.ts), and the ones this dome sent out. */
  picket?: { from: string; name: string; squad: Squad; at: number }[];
  picketOut?: { to: string; name: string; squad: Squad; at: number }[];
  /** Wrath of the Kraken: sorties, the outbox to the Covenant's board, and the board as last mirrored (core/wrath.ts). */
  wrath?: import('./wrath').WrathSave;
  /** The Dominion's crew: roles, morale, settlement events (core/crew.ts). Created at Magma Core 2. */
  crew?: import('./crewstate').CrewState;
  /** Mini-game progress, records and daily runs (core/minigames/*). */
  mini?: { nav?: import('./minigames/navigator').NavState; assault?: import('./minigames/assault').AssaultState; reactor?: import('./minigames/reactor').ReactorState; wreck?: import('./minigames/wreck').WreckState; disc?: import('./minigames/discovery').DiscState; ruins?: import('./minigames/ruins').RuinsState };
  /** Readable combat reports, newest first. */
  reports: CombatReport[];
  pvp: PvpState;
  log: { at: number; text: string }[];
  lastReport?: BattleReport & { title: string };
}

export const STAT_KEYS: StatKey[] = ['troopsTrained', 'monstersKilled', 'recruits', 'buildsCompleted', 'researchCompleted', 'rallies', 'cellsCaptured', 'crucibleWins', 'bountiesDone', 'staminaSpent', 'helpsRequested', 'gearUpgrades', 'raidsWon', 'scans', 'dredges', 'freighters', 'promotions', 'salvageClaims', 'depthsWins', 'intelDone', 'researchStarted', 'techDonations', 'rescues', 'pilotRuns', 'beastsSlain'];
const zeroStats = () => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
export const dayIndex = (ms: number) => Math.floor(ms / DAY);

export function newGame(now = Date.now(), seed = 0x5eabed): GameState {
  const plots: Record<string, PlotState> = Object.fromEntries(PLOTS.map((p) => [p.id, { building: null, level: 0 }]));
  const put = (id: string, b: BuildingId, lvl: number) => { plots[id] = { building: b, level: lvl }; };
  put('p_magmacore', 'magmacore', 1); put('p_exchanger', 'exchanger', 1); put('p_dome', 'dome', 1); put('p_barracks', 'barracks', 1);
  put('o1', 'quarry', 1); put('o2', 'ventrig', 1); put('o3', 'kelpfarm', 1);
  return {
    version: SAVE_VERSION, createdAt: now, now, rngSeed: seed, commander: 'Commander', domeName: 'Home Dome',
    badges: { owned: ['steel', 'cobalt'], equipped: 'steel' },
    warden: { strikes: [], rogues: {}, domes: [], honor: 0, nextPredatorAt: now + 6 * HOUR, serial: 0 },
    teleports: { random: 2, exact: 1 },
    resources: { obsidian: 1800, ventgas: 1500, rations: 1800, orichalcum: 150, isotope: 0 }, crystals: 300, stamina: 120, charge: 120, batteryCells: 2, batteryPacks: 1, chargeRefills: { day: 0, count: 0 },
    intel: { level: 1, xp: 0, done: 0, batch: -1, serial: 0, contacts: [], beacons: 1, forced: { day: 0, count: 0 } },
    plots, research: Object.fromEntries(RESEARCH.map((r) => [r.id, 0])),
    troops: { ironclad: 40, rifleman: 30, sapper: 15, rally: 0 }, wounded: emptySquad(),
    queues: { build: [], research: null, train: null, repair: null }, builderDroneUntil: 0,
    heroes: {
      bram: { id: 'bram', stars: 1, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} },
      rory: { id: 'rory', stars: 1, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} },
    },
    silverKeys: 1, goldKeys: 0, universalSignatures: 0, blankTags: { rare: 0, epic: 0, mythic: 0 }, skillManuals: 0, relicEssence: 0, combatManuals: 20, armory: [], pity: { silverEpic: 0, goldMythic: 0 },
    acceleratorMinutes: 30, materials: {}, veils: { '2h': 0, '8h': 1, '24h': 0, '3d': 0, '7d': 0, '30d': 0 }, prestigePoints: 0,
    thermal: { integrity: 100, gasOut: false }, breach: newBreach(),
    stats: zeroStats(),
    daily: { day: dayIndex(now), base: zeroStats(), claimed: [], milestonesClaimed: [] },
    quests: { chapter: 1, claimed: [] },
    login: { streak: 0, lastClaimDay: -1 },
    chests: { supplyReadyAt: now, beaconDay: -1 },
    bounties: { done: [] },
    events: { points: {}, claimed: {} },
    sublevel: newSublevel(now),
    ops: newOps(),
    systems: newSystems(),
    crucible: { rating: 1000, day: dayIndex(now), attempts: 0 },
    tutorial: { step: 0, done: false }, introSeen: false, mailClaimed: [],
    monthlyCards: { basic: { until: 0, lastClaimDay: -1 }, elite: { until: 0, lastClaimDay: -1 } },
    seasonPass: { season: 1, startedAt: now, xp: 0, premium: false, claimedFree: [], claimedPremium: [] },
    skins: { owned: ['default'], equipped: 'default' },
    offers: [], offerLog: {}, popups: { day: dayIndex(now), count: 0, lastAt: 0, queue: [] }, seenTier: 1,
    purchases: [], purchaseCounters: {}, totalSpendUsd: 0,
    compliance: { ...DEFAULT_COMPLIANCE },
    lastActiveAt: now, mapGrid: GRID, world: createWorld(seed), marches: [], gather: newGather(), covenant: newCovenant(), territory: newTerritory(null, now), reports: [], pvp: newPvp(now),
    log: [{ at: now, text: 'The Magma Core sputters to life inside a patched pressure dome. The cold presses in.' }],
  };
}

export function log(state: GameState, text: string) {
  state.log.unshift({ at: state.now, text });
  if (state.log.length > 80) state.log.length = 80;
}

/** Unique-enough id for queue items and marches. No module counter: the game server freezes module globals between requests. */
/** March Packs a commander can own (each is one permanent march queue). */
export const MARCH_PACK_MAX = 3;
export const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
