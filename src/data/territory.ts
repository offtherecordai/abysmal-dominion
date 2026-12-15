/**
 * Covenant territory on the Trench Map: the Abyssal Bastion, Sonar Pylons, the Leviathan Lure, Diplomacy & Accords,
 * Tactical Pins and the Covenant Shop. Distances are in map coordinates (0..599; one coordinate = 10 world units).
 */
import type { Grant } from '../monetization/catalog';

// ---------------- Diplomacy & Accords ----------------
export type Accord = 'allied' | 'truce' | 'neutral' | 'hostile';
export const ACCORDS: readonly Accord[] = ['allied', 'truce', 'neutral', 'hostile'];
export const ACCORD_NAME: Record<Accord, string> = { allied: 'Allied', truce: 'Truce / NAP', neutral: 'Neutral', hostile: 'Hostile' };
/** Teal-green allies, amber truce, slate-blue neutral, crimson for Hostile Covenants (amber and crimson are asked for by the design). */
export const ACCORD_COLOR: Record<Accord, string> = { allied: '#2dd4bf', truce: '#f5b84b', neutral: '#7c93b8', hostile: '#f43f5e' };
export const ACCORD_BLURB: Record<Accord, string> = {
  allied: 'Attacks are blocked both ways; Picket Fleets may stand watch on their domes, and their captains share Strata Pockets with you.',
  truce: 'A non-aggression pact: any attack asks you to confirm before your fleet sails.',
  neutral: 'No accord. Fair game, but no special standing.',
  hostile: 'Crimson nameplates and glowing hulls. Their strongholds can be rallied in one tap.',
};

// ---------------- Structures ----------------
export type StructureKind = 'bastion' | 'pylon' | 'lure';
export const STRUCTURE_NAME: Record<StructureKind, string> = { bastion: 'Abyssal Bastion', pylon: 'Sonar Pylon', lure: 'Leviathan Lure' };
export const STRUCTURE_BLURB: Record<StructureKind, string> = {
  bastion: 'The Covenant\'s anchor on the seabed. Projects the first glowing Territory Perimeter; every Sonar Pylon chains back to it.',
  pylon: 'Extends the illuminated grid. Must stand within reach of the Bastion or another Pylon; acoustic tethers link them.',
  lure: 'An acoustic and thermal lure inside the grid. Members feed it Bio-Cores; at full charge leadership calls a 30-minute Abyssal Hunt.',
};
/** Paid from the Covenant Alloy & Isotope Reserves. */
export const STRUCTURE_COST: Record<StructureKind, { orichalcum: number; isotope: number }> = {
  bastion: { orichalcum: 12000, isotope: 3000 },
  pylon: { orichalcum: 3000, isotope: 800 },
  lure: { orichalcum: 6000, isotope: 1800 },
};
/** Territory radius each structure projects (map coordinates). The Lure projects none. */
/** The Trench Map grew 2× (core/mapgeo.ts MAP_SCALE; a test keeps the two equal): reaches in coordinates grew with it. */
export const TERR_SCALE = 2;
export const STRUCTURE_RADIUS: Record<StructureKind, number> = { bastion: 22 * TERR_SCALE, pylon: 15 * TERR_SCALE, lure: 0 };
/** Closest two structures may stand, centre to centre. */
export const STRUCTURE_GAP = 12 * TERR_SCALE;
/** Seabed each structure covers (world units): domes cannot land on it. */
export const STRUCTURE_FOOT: Record<StructureKind, number> = { bastion: 80, pylon: 30, lure: 55 };
export const PYLON_MAX = 8;
/** A new Pylon must stand this far inside the reach of the structure it chains to (so the perimeters overlap). */
export const PYLON_OVERLAP = 4 * TERR_SCALE;

// ---------------- Dome Cluster ----------------
export const CLUSTER = { dredgePct: 15, garrisonPct: 20, defensePct: 10 } as const;

// ---------------- Reserves ----------------
/** Contributions from your own stores to the Covenant Alloy & Isotope Reserves (Honor for each). */
export interface ReservePacket { id: 'alloy' | 'isotope'; res: 'orichalcum' | 'isotope'; amount: number; honor: number }
export const RESERVE_PACKETS: ReservePacket[] = [
  { id: 'alloy', res: 'orichalcum', amount: 500, honor: 25 },
  { id: 'isotope', res: 'isotope', amount: 120, honor: 30 },
];
export const CONTRIBUTIONS_PER_DAY = 20;
/** What each fellow member pours into the reserves per hour (simulated members). */
export const RESERVE_PER_MEMBER_HOUR = { orichalcum: 25, isotope: 6 } as const;
export const RESERVE_CAP = { orichalcum: 90000, isotope: 24000 } as const;
/** A founded Covenant's charter: enough for its Bastion and one Pylon. */
export const CHARTER_RESERVES = { orichalcum: 15000, isotope: 3800 } as const;

// ---------------- Ranks ----------------
/** Lifetime Honor that lifts you a tier in a Covenant you joined (founders are its Warlord). Tier 4 and up are officers. */
export const TIER_HONOR = { 2: 50, 3: 150, 4: 600 } as const;

// ---------------- Tactical Pins ----------------
export type PinKind = 'anchor' | 'target' | 'defend';
export const PIN_KINDS: readonly PinKind[] = ['anchor', 'target', 'defend'];
export const PIN_NAME: Record<PinKind, string> = { anchor: 'Cluster Anchor', target: 'Primary Target', defend: 'Defend / Hold' };
export const PIN_BLURB: Record<PinKind, string> = {
  anchor: 'Where members should relocate their Home Domes to group up.',
  target: 'An enemy Dome, Bastion or Leviathan to focus.',
  defend: 'A friendly structure or Strata Pocket that needs reinforcement.',
};
export const PIN_COLOR: Record<PinKind, string> = { anchor: '#22d3ee', target: '#f43f5e', defend: '#34d399' };
export const PIN_MAX = 5;

// ---------------- Leviathan Lure & Abyssal Hunt ----------------
export const LURE = {
  /** Charge (%) per Bio-Core donated. */ perCore: 0.5,
  /** Charge (%) the other members add per hour. */ membersPerHour: 2,
  /** Most Bio-Cores you can feed the Lure per day. */ coresPerDay: 120,
  huntMs: 30 * 60_000,
  /** Every Behemoth rally musters for five minutes. */ rallyMs: 5 * 60_000,
  /** Share of the Behemoth's hull the other members' rallies strip every five minutes. */ membersShare: 0.07,
} as const;
export const BEHEMOTH_NAME = 'Trench Kraken';
/** Every Behemoth rally that lands brings these back (BioTags, Rig Plating and Abyssal Pearls). */
export const BEHEMOTH_STRIKE: Grant[] = [
  { type: 'tagDraw', rarity: 'epic', amount: 1 }, { type: 'material', id: 'rigPlating', amount: 3 }, { type: 'pearls', amount: 4 },
];
/** Felling the Behemoth before the 30 minutes run out: one chest for every member who struck it. */
export const BEHEMOTH_FELLED: Grant[] = [
  { type: 'tagDraw', rarity: 'epic', amount: 3 }, { type: 'material', id: 'rigPlating', amount: 8 }, { type: 'pearls', amount: 15 },
];

/**
 * Kraken Hunt: besides the Lure's own call, the Kraken surfaces on its own every 48 hours (19:00 UTC on even UTC
 * days) for a 30-minute frenzy. When the timer ends, every milestone your Covenant (hull stripped) and you (your own
 * strikes) reached pays out at once.
 */
export const KRAKEN_EVERY = 48 * 3_600_000;
export const KRAKEN_ANCHOR = 19 * 3_600_000;
export interface HuntMilestone { at: number; label: string; reward: Grant[] }
/** Covenant milestones: share of the Kraken's hull stripped by everyone. */
export const KRAKEN_COV_MILES: HuntMilestone[] = [
  { at: 0.25, label: '25%', reward: [{ type: 'crystals', amount: 50 }, { type: 'acceleratorMinutes', amount: 30 }] },
  { at: 0.5, label: '50%', reward: [{ type: 'material', id: 'rigPlating', amount: 5 }, { type: 'batteryCells', amount: 2 }] },
  { at: 0.75, label: '75%', reward: [{ type: 'tagDraw', rarity: 'epic', amount: 1 }, { type: 'pearls', amount: 6 }] },
  { at: 1, label: 'Felled', reward: [{ type: 'goldKeys', amount: 1 }, { type: 'material', id: 'schematics', amount: 1 }] },
];
/** Personal milestones: rallies of yours that struck the Kraken. */
export const KRAKEN_MY_MILES: HuntMilestone[] = [
  { at: 1, label: '1 strike', reward: [{ type: 'crystals', amount: 30 }, { type: 'batteryCells', amount: 1 }] },
  { at: 2, label: '2 strikes', reward: [{ type: 'material', id: 'rigPlating', amount: 4 }] },
  { at: 3, label: '3 strikes', reward: [{ type: 'tagDraw', rarity: 'epic', amount: 1 }, { type: 'batteryPacks', amount: 1 }] },
];

// ---------------- Trench Outposts ----------------
export type OutpostBuff = 'dredgePct' | 'marchPct' | 'defensePct' | 'trainPct' | 'researchPct' | 'hpPct';
export const OUTPOST_BUFF_NAME: Record<OutpostBuff, string> = {
  dredgePct: 'Dredging Speed', marchPct: 'March Speed', defensePct: 'Hull Defense', trainPct: 'Training Speed', researchPct: 'Research Speed', hpPct: 'Hull HP',
};
/**
 * Six Trench Outposts ring the Citadel across the 600 × 600 map. Each is the Ruin or Vent nearest its anchor: take it
 * (or have your Covenant hold it) and every member gets its buff while it is held.
 */
export interface OutpostDef { id: string; name: string; X: number; Y: number; buff: OutpostBuff; pct: number }
export const OUTPOSTS: OutpostDef[] = [
  { id: 'op_north', name: 'Northern Brine Outpost', X: 300, Y: 130, buff: 'dredgePct', pct: 10 },
  { id: 'op_east', name: 'Eastern Current Outpost', X: 470, Y: 300, buff: 'marchPct', pct: 5 },
  { id: 'op_south', name: 'Southern Bulwark Outpost', X: 300, Y: 470, buff: 'defensePct', pct: 8 },
  { id: 'op_west', name: 'Western Forge Outpost', X: 130, Y: 300, buff: 'trainPct', pct: 6 },
  { id: 'op_ne', name: 'Hadal Archive Outpost', X: 420, Y: 180, buff: 'researchPct', pct: 5 },
  { id: 'op_sw', name: 'Kelpwall Outpost', X: 180, Y: 420, buff: 'hpPct', pct: 6 },
];

// ---------------- Covenant Shop (personal merit shop) ----------------
export interface QmItem { id: string; name: string; honor: number; perDay: number; grant: Grant }
export const QM_ITEMS: QmItem[] = [
  { id: 'exact_tp', name: 'Exact Teleport', honor: 900, perDay: 1, grant: { type: 'teleport', kind: 'exact', amount: 1 } },
  { id: 'cores', name: 'Bio-Cores ×20', honor: 120, perDay: 5, grant: { type: 'material', id: 'bioCores', amount: 20 } },
  { id: 'plating', name: 'Rig Plating ×5', honor: 200, perDay: 3, grant: { type: 'material', id: 'rigPlating', amount: 5 } },
  { id: 'beacon', name: 'Standard Relay Beacon', honor: 260, perDay: 2, grant: { type: 'silverKeys', amount: 1 } },
  { id: 'accel', name: '30-min Hydro-Accelerator', honor: 80, perDay: 10, grant: { type: 'acceleratorMinutes', amount: 30 } },
  { id: 'isotope', name: 'Abyssal Isotope ×300', honor: 150, perDay: 5, grant: { type: 'resources', bag: { isotope: 300 } } },
];
