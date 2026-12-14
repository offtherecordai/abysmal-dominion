import type { TroopClass } from './troops';

export type Rarity = 'rare' | 'epic' | 'mythic';
/**
 * Three skills per hero:
 *  [0] Active · fleet combat: `burst` fires on battle rounds 1, 3 and 5 for +X% fleet damage.
 *  [1] Passive · fleet: `attack` / `defense` / `hp` % for the hero's specialty class, always on.
 *  [2] Sub-Level Push: `sublevel` (Sortie power), `salvage` (idle salvage chest), `gather` (pocket dredging
 *      speed) or `march` (march speed) while the hero sails.
 */
export type SkillKind = 'burst' | 'attack' | 'defense' | 'hp' | 'sublevel' | 'salvage' | 'gather' | 'march';
export interface HeroSkill { name: string; kind: SkillKind; /** % per skill level */ pctPerLevel: number }
export const SKILL_SLOT_NAME = ['Trench Skill · Active', 'Trench Skill · Passive', 'Sortie Skill'] as const;
export const SKILL_KIND_TEXT: Record<SkillKind, string> = {
  burst: 'fleet damage on rounds 1, 3 and 5', attack: 'attack', defense: 'defense', hp: 'hull HP',
  sublevel: 'Sortie power', salvage: 'idle salvage loot', gather: 'dredging speed', march: 'march speed',
};

/** Silhouette parts for the SVG portrait (until a painted PNG is dropped into public/sprites/heroes/<id>.png). */
export type HelmShape = 'dome' | 'visor' | 'crest' | 'lamp' | 'horn';
export type HeroWeapon = 'harpoon' | 'trident' | 'torpedo' | 'shield' | 'lantern' | 'anchor' | 'flag';

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  specialty: TroopClass;
  baseAttack: number;
  baseDefense: number;
  skills: [HeroSkill, HeroSkill, HeroSkill];
  /** Painted portrait already in public/sprites (the first nine heroes). */
  sprite?: string;
  look: { helm: HelmShape; weapon: HeroWeapon };
}

const sk = (name: string, kind: SkillKind, pctPerLevel: number): HeroSkill => ({ name, kind, pctPerLevel });

/** 24 heavy-armoured deep-sea commanders: 5 Mythic, 11 Epic (four of them the faction champions), 8 Rare, across the four submarine classes. */
export const HEROES: HeroDef[] = [
  // ---- Mythic ----
  { id: 'caspian', name: 'Caspian "Volt" Mako', title: 'Tidecaller of the Trench', rarity: 'mythic', specialty: 'rifleman', baseAttack: 104, baseDefense: 48,
    skills: [sk('Riptide Trident', 'burst', 6), sk('Bioluminous Surge', 'attack', 5), sk('Current Rider', 'march', 4)], sprite: 'hero_caspian_mako.jpg', look: { helm: 'crest', weapon: 'trident' } },
  { id: 'korrath', name: 'Korrath "Trench-Eye" Vane', title: 'Herald of the Deep', rarity: 'mythic', specialty: 'sapper', baseAttack: 95, baseDefense: 60,
    skills: [sk('Abyssal Rupture', 'burst', 6), sk('Chitin Shell', 'defense', 4), sk('Deep Prospector', 'gather', 6)], sprite: 'hero_korrath_vane.jpg', look: { helm: 'horn', weapon: 'harpoon' } },
  { id: 'gideon', name: 'Lord Gideon "Hullguard" Ward', title: 'Knight of the Drowned Order', rarity: 'mythic', specialty: 'ironclad', baseAttack: 58, baseDefense: 102,
    skills: [sk('Drowned Oath', 'burst', 5), sk('Tower Bulwark', 'hp', 5), sk('Vanguard Doctrine', 'sublevel', 5)], sprite: 'hero_gideon_ward.jpg', look: { helm: 'visor', weapon: 'shield' } },
  { id: 'nerissa', name: 'Admiral Nerissa "Leviathan-Caller" Thorne', title: 'Sovereign of the Rally Fleet', rarity: 'mythic', specialty: 'rally', baseAttack: 82, baseDefense: 88,
    skills: [sk('Kraken Horn', 'burst', 7), sk('Flagship Bulwark', 'hp', 4), sk('Fleet Doctrine', 'sublevel', 6)], look: { helm: 'crest', weapon: 'flag' } },
  { id: 'vex', name: 'Vex "Black-Tide" Morrow', title: 'Torpedo Archon', rarity: 'mythic', specialty: 'rifleman', baseAttack: 112, baseDefense: 42,
    skills: [sk('Hadal Salvo', 'burst', 7), sk('Cavitation Rounds', 'attack', 4), sk('Wreck Scavenger', 'salvage', 6)], look: { helm: 'lamp', weapon: 'torpedo' } },
  // ---- Epic ----
  { id: 'mara', name: 'Mara "Twin-Bolt" Vance', title: 'Harpoon Markswoman', rarity: 'epic', specialty: 'rifleman', baseAttack: 66, baseDefense: 34,
    skills: [sk('Barbed Bolt', 'burst', 4), sk('Steady Crank', 'attack', 3), sk('Long Haul', 'march', 3)], sprite: 'hero_mara_vance.jpg', look: { helm: 'visor', weapon: 'harpoon' } },
  { id: 'silas', name: 'Silas "Plague-Bell" Crowe', title: 'Lantern Plague-Diver', rarity: 'epic', specialty: 'sapper', baseAttack: 64, baseDefense: 40,
    skills: [sk('Gas Lantern', 'burst', 4), sk('Miasma Veil', 'defense', 3), sk('Vent Sniffer', 'gather', 4)], sprite: 'hero_silas_crowe.jpg', look: { helm: 'lamp', weapon: 'lantern' } },
  { id: 'soren', name: 'Soren "Gloom" Hale', title: 'Deep-Suit Warden', rarity: 'epic', specialty: 'ironclad', baseAttack: 42, baseDefense: 63,
    skills: [sk('Ram Plating', 'burst', 3), sk('Sealed Suit', 'hp', 3), sk('Pressure Discipline', 'sublevel', 4)], sprite: 'hero_soren_hale.jpg', look: { helm: 'dome', weapon: 'shield' } },
  { id: 'ilka', name: 'Ilka "Siren-Lamp" Varo', title: 'Lantern Recon Diver', rarity: 'epic', specialty: 'sapper', baseAttack: 61, baseDefense: 38,
    skills: [sk('Blinding Flare', 'burst', 4), sk('Ghost Wake', 'attack', 3), sk('Echo Survey', 'gather', 4)], look: { helm: 'lamp', weapon: 'harpoon' } },
  { id: 'hadrian', name: 'Hadrian "Bulwark" Kade', title: 'Hull Warden', rarity: 'epic', specialty: 'ironclad', baseAttack: 44, baseDefense: 66,
    skills: [sk('Bulkhead Wall', 'burst', 3), sk('Riveted Plate', 'defense', 3), sk('Salvage Claim', 'salvage', 4)], look: { helm: 'visor', weapon: 'anchor' } },
  { id: 'juno', name: 'Juno "Riptide" Okafor', title: 'Fleet Signaller', rarity: 'epic', specialty: 'rally', baseAttack: 52, baseDefense: 56,
    skills: [sk('Signal Barrage', 'burst', 4), sk('Relay Mesh', 'hp', 3), sk('Convoy Lines', 'march', 4)], look: { helm: 'crest', weapon: 'flag' } },
  { id: 'cassia', name: 'Cassia "Coldwire" Renn', title: 'Torpedo Engineer', rarity: 'epic', specialty: 'rifleman', baseAttack: 68, baseDefense: 32,
    skills: [sk('Wire-Guided Volley', 'burst', 5), sk('Warhead Tuning', 'attack', 3), sk('Depth Charts', 'sublevel', 3)], look: { helm: 'dome', weapon: 'torpedo' } },
  // ---- Faction champions (Dec 2026, Art Batch 24): one new Veteran per faction ----
  { id: 'brandt', name: 'Augustin "Rivet-Wall" Brandt', title: 'Brass Dominion Siege Engineer', rarity: 'epic', specialty: 'ironclad', baseAttack: 46, baseDefense: 68,
    skills: [sk('Tower Shield Wall', 'burst', 4), sk('Riveted Plating', 'defense', 4), sk('Siege Doctrine', 'sublevel', 4)], look: { helm: 'dome', weapon: 'shield' } },
  { id: 'asher', name: 'Mordecai "Glyph-Bound" Asher', title: 'Drowned Order Relic Keeper', rarity: 'epic', specialty: 'sapper', baseAttack: 62, baseDefense: 42,
    skills: [sk('Curse of the Deep', 'burst', 4), sk('Glyph-Stone Ward', 'defense', 3), sk('Relic Sense', 'salvage', 5)], look: { helm: 'lamp', weapon: 'lantern' } },
  { id: 'marisol', name: 'Marisol "Undertow" Reyes', title: 'Tideborn Wave-Scout', rarity: 'epic', specialty: 'rally', baseAttack: 54, baseDefense: 54,
    skills: [sk('Sonar Lantern', 'burst', 4), sk('Fin-Plate Grace', 'hp', 3), sk('Current Reader', 'gather', 5)], look: { helm: 'crest', weapon: 'lantern' } },
  { id: 'sable', name: 'Sable "Red-Seam" Kurtz', title: 'Rift Legion Assault Leader', rarity: 'epic', specialty: 'rifleman', baseAttack: 70, baseDefense: 32,
    skills: [sk('Rift Harpoon', 'burst', 5), sk('Red-Seam Fury', 'attack', 3), sk('Breakthrough', 'march', 3)], look: { helm: 'horn', weapon: 'harpoon' } },
  // ---- Rare ----
  { id: 'rory', name: 'Rory "Cinder" Shaw', title: 'Harpoon Scrapper', rarity: 'rare', specialty: 'rifleman', baseAttack: 45, baseDefense: 25,
    skills: [sk('Steady Line', 'burst', 3), sk('Wrench Tough', 'attack', 2), sk('Scrap Hauler', 'salvage', 3)], sprite: 'hero_rory_shaw.jpg', look: { helm: 'dome', weapon: 'harpoon' } },
  { id: 'orin', name: 'Orin "Kelp-Ghost" Moss', title: 'Kelp-Forest Salvager', rarity: 'rare', specialty: 'sapper', baseAttack: 41, baseDefense: 30,
    skills: [sk('Anchor Charge', 'burst', 3), sk('Kelp Camouflage', 'defense', 2), sk('Kelp Reaper', 'gather', 3)], sprite: 'hero_orin_moss.jpg', look: { helm: 'horn', weapon: 'anchor' } },
  { id: 'bram', name: 'Bram "Bedrock" Krag', title: 'Drill-Suit Brawler', rarity: 'rare', specialty: 'ironclad', baseAttack: 34, baseDefense: 44,
    skills: [sk('Hammer Drill', 'burst', 2), sk('Iron Lung', 'hp', 2), sk('Bedrock March', 'sublevel', 3)], sprite: 'hero_bram_krag.jpg', look: { helm: 'visor', weapon: 'shield' } },
  { id: 'tobin', name: 'Tobin "Ballast" Grey', title: 'Ballast Hauler', rarity: 'rare', specialty: 'ironclad', baseAttack: 32, baseDefense: 46,
    skills: [sk('Ballast Drop', 'burst', 2), sk('Ballast Tanks', 'defense', 2), sk('Heavy Holds', 'gather', 3)], look: { helm: 'dome', weapon: 'anchor' } },
  { id: 'wren', name: 'Wren "Echo" Salt', title: 'Sonar Cadet', rarity: 'rare', specialty: 'sapper', baseAttack: 40, baseDefense: 28,
    skills: [sk('Ping Strike', 'burst', 3), sk('Quick Fins', 'attack', 2), sk('Swift Survey', 'march', 3)], look: { helm: 'crest', weapon: 'lantern' } },
  { id: 'dagny', name: 'Dagny "Rivet" Holm', title: 'Torpedo Loader', rarity: 'rare', specialty: 'rifleman', baseAttack: 46, baseDefense: 24,
    skills: [sk('Hot Reload', 'burst', 3), sk('Loader Drill', 'attack', 2), sk('Depth Gauge', 'sublevel', 3)], look: { helm: 'visor', weapon: 'torpedo' } },
  { id: 'pell', name: 'Pell "Anchor" Marsh', title: 'Signal Bosun', rarity: 'rare', specialty: 'rally', baseAttack: 36, baseDefense: 40,
    skills: [sk('Flare Signal', 'burst', 3), sk('Bosun\'s Call', 'hp', 2), sk('Tow Lines', 'salvage', 3)], look: { helm: 'horn', weapon: 'flag' } },
  { id: 'quill', name: 'Quill "Brine" Fadden', title: 'Kelp Harvester', rarity: 'rare', specialty: 'sapper', baseAttack: 38, baseDefense: 31,
    skills: [sk('Net Snare', 'burst', 2), sk('Brine Skin', 'defense', 2), sk('Harvest Rhythm', 'gather', 4)], look: { helm: 'lamp', weapon: 'trident' } },
];

/**
 * Heroes retired when the roster was replaced. Saves that still hold one are converted
 * to the new hero of the same rarity and troop class (see core/save.ts).
 */
export const RETIRED_HEROES: Record<string, string> = {
  thalassa: 'korrath', varga: 'gideon', isolde: 'caspian', sigrun: 'gideon', kaelen: 'caspian',
  okoro: 'silas', rhoswen: 'silas', tamsin: 'soren', dax: 'soren', corvin: 'mara',
  brack: 'rory', pim: 'rory', nell: 'orin', oona: 'orin', hask: 'bram',
};
/** A brand-new save starts with two heroes: Krag holds the front line (Hullguard), Shaw fires from the back (Spearhead). */
export const STARTER_HEROES = ['bram', 'rory'] as const;
export const STARTER_HERO = 'rory';
export const HERO_BY_ID = Object.fromEntries(HEROES.map((h) => [h.id, h])) as Record<string, HeroDef>;
/** Heroes whose painted portrait has a three-frame idle loop (public/sprites/heroes/<id>_idle1-3.webp). */
export const IDLE_HEROES = new Set(['brandt', 'asher', 'marisol', 'sable']);

// ---------------- BioTags & Clearance Ranks ----------------
/** Hero grades as players see them: Standard (blue), Veteran (purple), Apex (the top grade). */
export const RARITY_NAME: Record<Rarity, string> = { rare: 'Standard', epic: 'Veteran', mythic: 'Apex' };
/** A hero's BioTags needed to recruit them. */
export const UNLOCK_TAGS: Record<Rarity, number> = { rare: 10, epic: 20, mythic: 40 };
/** Clearance Ranks I-V, five sub-tiers each: 25 promotions per hero. */
export const RANK_NAMES = ['I', 'II', 'III', 'IV', 'V'] as const;
export const TIERS_PER_RANK = 5;
export const MAX_STEP = RANK_NAMES.length * TIERS_PER_RANK;
/** BioTags per sub-tier while in Rank I, II, III, IV, V (I→II costs 50 in all, II→III 100, III→IV 200, IV→V 300). */
export const TIER_TAG_COST = [10, 20, 40, 60, 80];
/** What each sub-tier adds: +5% hero Unit Attack and Unit Defense, +0.4% Sortie Power. */
export const STEP_STAT_PCT = 5;
export const STEP_SORTIE_PCT = 0.4;
/** The rank a hero holds after `step` promotions (1-5). */
export const rankOf = (step: number) => Math.min(RANK_NAMES.length, 1 + Math.floor(Math.max(0, step) / TIERS_PER_RANK));
/** Kept for saves and tests from before Clearance Ranks: a rank is still stored as `stars`. */
export const MAX_STARS = 5;
export const MAX_SKILL_LEVEL = 5;
/** XP one Combat Manual gives; a hero needs heroXpNeed(level) XP to reach the next level. */
export const MANUAL_XP = 100;
export const heroXpNeed = (level: number) => Math.round(100 * Math.pow(1.08, level - 1));
/** Path a painted portrait can be dropped at to replace the SVG silhouette, no code changes needed. */
export const heroPortraitPath = (id: string) => `heroes/${id}.png`;
export const SKILL_MANUAL_COST = [0, 5, 15, 40, 100]; // index = current level

// ---------------- Sonar Relay ----------------
/** Relay Beacons: Standard (stored as `silverKeys`) and Deep-Pulse (`goldKeys`). */
export type KeyType = 'silver' | 'gold';
export const BEACON_NAME: Record<KeyType, string> = { silver: 'Standard Relay Beacon', gold: 'Deep-Pulse Relay Beacon' };
export type ScanKind = 'tags' | 'manuals' | 'plating' | 'blank' | 'hero';
export interface ScanEntry { kind: ScanKind; rarity?: Rarity; min: number; max: number; /** Chance in percent (each table sums to 100). */ pct: number }
/** Published odds of one scan (shown in the Sonar Relay, as App Store / Google Play and several regions require). */
export const SCAN_TABLE: Record<KeyType, ScanEntry[]> = {
  silver: [
    { kind: 'tags', rarity: 'rare', min: 1, max: 3, pct: 40 },
    { kind: 'manuals', min: 10, max: 20, pct: 25 },
    { kind: 'plating', min: 5, max: 10, pct: 15 },
    { kind: 'tags', rarity: 'epic', min: 1, max: 2, pct: 12 },
    { kind: 'blank', rarity: 'rare', min: 1, max: 1, pct: 6 },
    { kind: 'tags', rarity: 'mythic', min: 1, max: 1, pct: 1.5 },
    { kind: 'hero', rarity: 'rare', min: 1, max: 1, pct: 0.5 },
  ],
  gold: [
    { kind: 'tags', rarity: 'epic', min: 2, max: 4, pct: 38 },
    { kind: 'tags', rarity: 'mythic', min: 1, max: 3, pct: 18 },
    { kind: 'manuals', min: 30, max: 50, pct: 14 },
    { kind: 'plating', min: 15, max: 25, pct: 12 },
    { kind: 'blank', rarity: 'epic', min: 1, max: 2, pct: 10 },
    { kind: 'blank', rarity: 'mythic', min: 1, max: 1, pct: 4 },
    { kind: 'hero', rarity: 'epic', min: 1, max: 1, pct: 3 },
    { kind: 'hero', rarity: 'mythic', min: 1, max: 1, pct: 1 },
  ],
};
/** Standard: Veteran BioTags at least every 10 scans. Deep-Pulse: an Apex hero recruited directly by scan 30. */
export const PITY = { silverEpic: 10, goldMythic: 30 } as const;
export const PITY_SILVER: ScanEntry = { kind: 'tags', rarity: 'epic', min: 3, max: 3, pct: 0 };
export const PITY_GOLD: ScanEntry = { kind: 'hero', rarity: 'mythic', min: 1, max: 1, pct: 0 };

// ---------------- Relic Gear (deep-sea diving equipment) ----------------
export type GearSlot = 'helm' | 'harpoon' | 'exosuit' | 'rebreather';
export const GEAR_SLOTS: readonly GearSlot[] = ['helm', 'harpoon', 'exosuit', 'rebreather'];
/** Saves and clients from before the diving-gear rename still use these slot names. */
export const LEGACY_GEAR_SLOT: Record<string, GearSlot> = { cuirass: 'exosuit', sigil: 'rebreather' };

/**
 * Two upgrade tracks per piece:
 * - Enhancement level +1..+100 (Abyssal Ore, Hydrothermal Gas and Abyssal Alloy): raises the stats; frame tier and glow follow it.
 * - Mastery stars 0..5★ (Pulse Filaments from Leviathans & Trench Krakens): multiplies the piece's stats.
 * A piece can be unequipped into the Armory and equipped on another hero.
 */
export interface GearPiece { level: number; stars: number }
export interface GearItem extends GearPiece { id: string; slot: GearSlot }
export const GEAR_MAX_LEVEL = 100;
export const GEAR_MAX_STARS = 5;
export const MASTERY_PCT_PER_STAR = 20;
export const GEAR_TIERS = [
  { name: 'Standard Alloy', from: 1 },
  { name: 'Reinforced Cobalt', from: 25 },
  { name: 'Deep-Sea Abyssal', from: 50 },
  { name: 'Abyssal Mythic', from: 75 },
] as const;
/** 1-4 for a piece at this enhancement level. */
export const gearTier = (level: number) => (level >= 75 ? 4 : level >= 50 ? 3 : level >= 25 ? 2 : 1);

/** Every gear stat is a percentage for the fleet the hero sails with. */
export type GearStatKey = 'attack' | 'armor' | 'speed' | 'sublevel';
export const GEAR_STAT_KEYS: readonly GearStatKey[] = ['attack', 'armor', 'speed', 'sublevel'];
export const GEAR_STAT_LABEL: Record<GearStatKey, string> = { attack: 'Troop Attack', armor: 'Troop Armor', speed: 'March Speed', sublevel: 'Sortie Power' };
export interface GearDef { name: string; label: string; stats: [GearStatKey, number, number][] }
/** Per slot: two stats as [stat, % at +1, extra % per level]. */
export const GEAR_DEFS: Record<GearSlot, GearDef> = {
  helm: { name: 'Pressure Helm', label: 'Helm', stats: [['armor', 1, 0.1], ['sublevel', 0.6, 0.08]] },
  harpoon: { name: 'Relic Harpoon', label: 'Harpoon', stats: [['attack', 1.2, 0.13], ['sublevel', 0.4, 0.06]] },
  exosuit: { name: 'Abyssal Exosuit', label: 'Exosuit', stats: [['armor', 1.2, 0.13], ['attack', 0.4, 0.05]] },
  rebreather: { name: 'Closed-Loop Rebreather', label: 'Rebreather', stats: [['speed', 0.8, 0.07], ['sublevel', 0.6, 0.08]] },
};
