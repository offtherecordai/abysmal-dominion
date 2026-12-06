/**
 * Sub-Level Push: the 5v5 depth strata. Stages are numbered globally (1, 2, 3 …) and shown as chapter-node
 * labels: 20 nodes a chapter (1-1 … 1-20, 2-1 …), with no end. Every 5th node is a guarded node, every 10th a
 * Leviathan boss node, and every boss node of a chapter's 10th or 20th is a Depth Milestone.
 *
 * Everything here is plain data and pure functions: the browser and the game server both read it.
 */
import type { TroopClass } from './troops';
import type { Grant } from '../monetization/catalog';
import type { ResourceBag } from './resources';

export const NODES_PER_CHAPTER = 20;
export const chapterOf = (g: number) => Math.floor((Math.max(1, g) - 1) / NODES_PER_CHAPTER) + 1;
export const nodeOf = (g: number) => ((Math.max(1, g) - 1) % NODES_PER_CHAPTER) + 1;
export const stageLabel = (g: number) => `${chapterOf(g)}-${nodeOf(g)}`;
/** A guarded node (every 5th): one elite monster leads the pack. */
export const isGuardStage = (g: number) => nodeOf(g) % 5 === 0 && nodeOf(g) % 10 !== 0;
/** A boss node (every 10th): a Leviathan with two escorts. */
export const isBossStage = (g: number) => nodeOf(g) % 10 === 0;

/**
 * Depth strata: each chapter is one descent into a harsher pressure zone. Chapters past the fifth go on down the
 * Hadal Trench without end.
 */
export const STRATA = [
  { name: 'Kelp Shelf', from: 250, to: 980 },
  { name: 'Vent Fields', from: 1000, to: 1800 },
  { name: 'Midnight Drop', from: 1850, to: 3000 },
  { name: 'Abyssal Plain', from: 3050, to: 5500 },
  { name: 'Hadal Trench', from: 5550, to: 10900 },
] as const;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
export const roman = (n: number) => ROMAN[n - 1] ?? String(n);
/** The stratum number a chapter belongs to (1-5; every chapter past the fifth is in Stratum V). */
export const stratumOf = (c: number) => Math.min(STRATA.length, Math.max(1, c));
export const stratumLabel = (c: number) => `Stratum ${roman(stratumOf(c))}`;
export const chapterName = (c: number) => (c <= STRATA.length ? STRATA[c - 1].name : `Hadal Trench ${roman(c - STRATA.length + 1)}`);
/** Depth of a stage in metres: spread across its stratum's bracket, then on down the trench in 25 m steps. */
export function depthMeters(g: number): number {
  const c = chapterOf(g), n = nodeOf(g);
  if (c <= STRATA.length) { const s = STRATA[c - 1]; return Math.round(s.from + ((s.to - s.from) * (n - 1)) / (NODES_PER_CHAPTER - 1)); }
  return STRATA[STRATA.length - 1].to + ((c - STRATA.length - 1) * NODES_PER_CHAPTER + n) * 25;
}
/** Ambient pressure: one atmosphere at the surface plus one for every 10 m of water. */
export const pressureAtm = (m: number) => Math.round(m / 10) + 1;
export const depthText = (g: number) => `${depthMeters(g).toLocaleString('en-US')} m · ${pressureAtm(depthMeters(g)).toLocaleString('en-US')} ATM`;
/** Every 5th node is a Pressure Bulkhead, every 10th a Leviathan Gate: both must be breached to go deeper. */
export const gateName = (g: number) => (isBossStage(g) ? 'Leviathan Gate' : isGuardStage(g) ? 'Pressure Bulkhead' : '');

// ---------------- Combat tuning ----------------
export const TICKS_PER_SECOND = 10;
/** A stage not won in this time is lost: the squad runs out of air. */
export const BATTLE_SECONDS = 90;
export const MAX_TICKS = BATTLE_SECONDS * TICKS_PER_SECOND;
/** Counter triangle: Hullguards > Spearheads > Divers > Hullguards. Applies both ways (more dealt, less taken). */
export const COUNTER_PCT = 15;
export const BEATS: Partial<Record<TroopClass, TroopClass>> = { ironclad: 'rifleman', rifleman: 'sapper', sapper: 'ironclad' };
/** Goliaths: heavy breakers, extra damage against bosses and guards. */
export const GOLIATH_BOSS_PCT = 30;
/** Seconds between attacks, by class. */
export const ATTACK_INTERVAL: Record<TroopClass, number> = { ironclad: 1.25, rifleman: 0.95, sapper: 0.8, rally: 1.5 };
/** Quick Battle and Skip open once the squad's power beats the stage's recommended power by this much. */
export const QUICK_RATIO = 1.25;

// ---------------- Monsters ----------------
export interface MonsterKind { id: string; name: string; cls: TroopClass; sprite: string; hp: number; atk: number; def: number }
export const MONSTERS: Record<string, MonsterKind> = {
  crab: { id: 'crab', name: 'Brine-Shell Crab', cls: 'ironclad', sprite: 'beast_crab', hp: 1.5, atk: 0.75, def: 1.4 },
  wyrm: { id: 'wyrm', name: 'Vent-Crawler Wyrm', cls: 'rally', sprite: 'beast_wyrm', hp: 1.3, atk: 1.2, def: 1.1 },
  eel: { id: 'eel', name: 'Lantern Eel', cls: 'sapper', sprite: 'beast_eel', hp: 0.8, atk: 1.1, def: 0.7 },
  angler: { id: 'angler', name: 'Abyssal Angler', cls: 'rifleman', sprite: 'beast_angler', hp: 0.75, atk: 1.25, def: 0.7 },
};
export interface BossKind { name: string; title: string; sprite: string; cls: TroopClass }
const BOSSES: BossKind[] = [
  { name: 'Trench Leviathan', title: 'Hunter of the Shelf', sprite: 'beast_leviathan', cls: 'rally' },
  { name: 'The Iron-Trap Anemone', title: 'Stationary Predator', sprite: 'boss_iron_trap_anemone', cls: 'ironclad' },
  { name: 'The Maw-Cluster', title: 'Trench Horror', sprite: 'boss_maw_cluster', cls: 'sapper' },
  { name: 'Abyssal Sentinel', title: 'Warden of the Glyphs', sprite: 'guardian_sentinel', cls: 'ironclad' },
  { name: 'The Gluttonous Void', title: 'Amorphous Devourer', sprite: 'boss_gluttonous_void', cls: 'rifleman' },
  { name: 'The Carrion-Crab', title: 'Salvaged Monstrosity', sprite: 'boss_carrion_crab', cls: 'ironclad' },
  { name: 'The Chained Synapse', title: 'Colonial Abomination', sprite: 'boss_chained_synapse', cls: 'rifleman' },
  { name: 'Trench Colossus', title: 'The Deep Made Flesh', sprite: 'guardian_colossus', cls: 'rally' },
];

/** One monster on the enemy side. Slots 0-1 are the frontline, 2-4 the backline. */
export interface EnemySpec { slot: number; name: string; cls: TroopClass; sprite: string; hp: number; atk: number; def: number; boss?: 'guard' | 'boss' }
export interface StageDef { g: number; label: string; name: string; chapter: number; node: number; kind: 'normal' | 'guard' | 'boss'; enemies: EnemySpec[]; firstClear: Grant[] }

/**
 * How much stronger a stage's monsters are than stage 1's. Grows quickly early, then slows to a steady climb, so
 * the road never ends but each new chapter asks for real upgrades.
 */
export const stageScale = (g: number) => Math.pow(1 + 0.11 * (g - 1), 1.55) * Math.min(1, 0.3 + 0.1 * g);
/** The first stages send fewer monsters, so a single starting hero can win 1-1. */
const packSize = (g: number) => (g === 1 ? 2 : g <= 3 ? 3 : g <= 6 ? 4 : 5);
const BASE = { hp: 900, atk: 46, def: 26 };

const FRONT_PATTERNS: [string, string][] = [['crab', 'crab'], ['crab', 'wyrm'], ['wyrm', 'crab'], ['crab', 'eel'], ['wyrm', 'wyrm']];
const BACK_PATTERNS: [string, string, string][] = [['angler', 'eel', 'angler'], ['eel', 'angler', 'eel'], ['angler', 'angler', 'eel'], ['eel', 'eel', 'angler'], ['angler', 'crab', 'angler']];

export function bossFor(g: number): BossKind { return BOSSES[(Math.floor((g - 1) / 10)) % BOSSES.length]; }

export function stageDef(g: number): StageDef {
  const chapter = chapterOf(g), node = nodeOf(g);
  const kind: StageDef['kind'] = isBossStage(g) ? 'boss' : isGuardStage(g) ? 'guard' : 'normal';
  const k = stageScale(g);
  const mk = (slot: number, id: string, mult = 1): EnemySpec => {
    const m = MONSTERS[id];
    return { slot, name: m.name, cls: m.cls, sprite: m.sprite, hp: Math.round(BASE.hp * m.hp * k * mult), atk: Math.round(BASE.atk * m.atk * k * mult), def: Math.round(BASE.def * m.def * Math.sqrt(k) * Math.sqrt(mult)) };
  };
  const front = FRONT_PATTERNS[(g * 7 + chapter) % FRONT_PATTERNS.length];
  const back = BACK_PATTERNS[(g * 3 + chapter * 5) % BACK_PATTERNS.length];
  let enemies: EnemySpec[];
  let name: string;
  if (kind === 'boss') {
    const b = bossFor(g);
    enemies = [
      { slot: 0, name: b.name, cls: b.cls, sprite: b.sprite, hp: Math.round(BASE.hp * 6.2 * k), atk: Math.round(BASE.atk * 2.3 * k), def: Math.round(BASE.def * 1.6 * Math.sqrt(k)), boss: 'boss' },
      mk(2, back[0], 0.85), mk(4, back[2], 0.85),
    ];
    name = b.name;
  } else if (kind === 'guard') {
    const lead = front[0];
    enemies = [{ ...mk(0, lead, 2.4), name: `Elder ${MONSTERS[lead].name}`, boss: 'guard' }, mk(1, front[1]), mk(2, back[0]), mk(3, back[1]), mk(4, back[2])];
    name = `${chapterName(chapter)} Bulkhead`;
  } else {
    enemies = [mk(0, front[0]), mk(2, back[0]), mk(1, front[1]), mk(3, back[1]), mk(4, back[2])].slice(0, packSize(g)).sort((x, y) => x.slot - y.slot);
    name = `${chapterName(chapter)} · ${['Drift', 'Shelf', 'Fissure', 'Wreck Line', 'Kelp Wall', 'Vent Mouth', 'Sink', 'Gully', 'Spine', 'Hollow'][(node - 1) % 10]}`;
  }
  return { g, label: stageLabel(g), name, chapter, node, kind, enemies, firstClear: firstClearFor(g, kind) };
}

function firstClearFor(g: number, kind: StageDef['kind']): Grant[] {
  if (kind === 'boss') return [{ type: 'crystals', amount: 80 + g * 3 }, { type: 'expManuals', amount: 10 + Math.floor(g / 4) }, { type: 'tagDraw', rarity: g >= 120 ? 'mythic' : g >= 40 ? 'epic' : 'rare', amount: g >= 120 ? 1 : g >= 40 ? 2 : 3 }, { type: 'blueprints', amount: 6 + Math.floor(g / 10) }];
  if (kind === 'guard') return [{ type: 'crystals', amount: 40 + g * 2 }, { type: 'combatManuals', amount: 6 + Math.floor(g / 5) }, { type: 'expManuals', amount: 5 + Math.floor(g / 8) }, { type: 'tagDraw', rarity: 'rare', amount: 1 }];
  return [{ type: 'resources', bag: { obsidian: 260 * g, ventgas: 200 * g, orichalcum: 6 * g } }, { type: 'combatManuals', amount: 2 + Math.floor(g / 10) }];
}

// ---------------- Sortie Skills ----------------
/** What a hero's Ultimate does when its energy bar fills (or the player taps it in Manual mode). */
export type UltKind = 'shockwave' | 'shield' | 'barrage' | 'stun' | 'repair' | 'pierce' | 'rally';
/** The hero's always-on Sub-Level Push trait. */
export type PassiveKind = 'lowArmor' | 'bossCrit' | 'atkAura' | 'hpAura' | 'energy' | 'execute' | 'thorns' | 'regen';
export interface ExpSkillDef { ult: { name: string; kind: UltKind }; passive: { name: string; kind: PassiveKind } }

export const ULT_TEXT: Record<UltKind, (p: number) => string> = {
  shockwave: (p) => `A sonar shockwave hits every enemy for ${p}% attack.`,
  shield: (p) => `Raises a shield dome over the whole squad that absorbs ${p}% of this hero's max hull.`,
  barrage: (p) => `Fires 5 harpoons at the weakest enemies, ${p}% attack each.`,
  stun: (p) => `A bio-electric arc hits the front enemy for ${p}% attack and stuns the two nearest for 2.5 s.`,
  repair: (p) => `A hull repair pulse restores ${p}% of this hero's attack to every ally.`,
  pierce: (p) => `One armor-piercing torpedo into the toughest enemy for ${p}% attack, ignoring half its armor.`,
  rally: (p) => `Signals the attack: the whole squad deals +${p}% damage for 6 s.`,
};
export const PASSIVE_TEXT: Record<PassiveKind, (p: number) => string> = {
  lowArmor: (p) => `+${p}% armor while below half hull.`,
  bossCrit: (p) => `+${p}% critical chance against guards and Leviathans.`,
  atkAura: (p) => `Every ally deals +${p}% damage.`,
  hpAura: (p) => `Every ally has +${p}% max hull.`,
  energy: (p) => `Charges its Ultimate ${p}% faster.`,
  execute: (p) => `+${p}% damage to enemies below 30% hull.`,
  thorns: (p) => `Reflects ${p}% of the damage it takes back at the attacker.`,
  regen: (p) => `Repairs ${(p / 5).toFixed(1)}% of its max hull every 3 s.`,
};

const xs = (ult: string, uk: UltKind, passive: string, pk: PassiveKind): ExpSkillDef => ({ ult: { name: ult, kind: uk }, passive: { name: passive, kind: pk } });
export const EXP_SKILLS: Record<string, ExpSkillDef> = {
  caspian: xs('Volt Cascade', 'stun', 'Tidecaller\'s Wake', 'atkAura'),
  korrath: xs('Abyssal Rupture', 'shockwave', 'Trench-Eye Mark', 'execute'),
  gideon: xs('Drowned Oath Dome', 'shield', 'Last Bulwark', 'lowArmor'),
  nerissa: xs('Kraken Horn', 'rally', 'Flagship Plating', 'hpAura'),
  vex: xs('Hadal Torpedo', 'pierce', 'Leviathan Hunter', 'bossCrit'),
  mara: xs('Harpoon Barrage', 'barrage', 'Twin-Bolt Aim', 'bossCrit'),
  silas: xs('Miasma Burst', 'shockwave', 'Plague-Bell Toll', 'execute'),
  soren: xs('Hull Repair Pulse', 'repair', 'Sealed Suit', 'lowArmor'),
  ilka: xs('Blinding Flare', 'stun', 'Siren Charge', 'energy'),
  hadrian: xs('Bulkhead Dome', 'shield', 'Riveted Spikes', 'thorns'),
  juno: xs('Relay Mend', 'repair', 'Signal Relay', 'energy'),
  cassia: xs('Wire-Guided Torpedo', 'pierce', 'Coldwire Finish', 'execute'),
  rory: xs('Harpoon Volley', 'barrage', 'Scrapper\'s Grit', 'atkAura'),
  orin: xs('Anchor Snare', 'stun', 'Kelp Mending', 'regen'),
  bram: xs('Hammer Quake', 'shockwave', 'Drill Spikes', 'thorns'),
  tobin: xs('Ballast Wall', 'shield', 'Ballast Plating', 'hpAura'),
  wren: xs('Sonar Shockwave', 'shockwave', 'Echo Charge', 'energy'),
  dagny: xs('Hot-Loaded Torpedo', 'pierce', 'Loader\'s Eye', 'bossCrit'),
  pell: xs('Flare Signal', 'rally', 'Bosun\'s Patch', 'regen'),
  quill: xs('Net Snare', 'stun', 'Brine Finish', 'execute'),
};
export const FALLBACK_SKILL = xs('Harpoon Volley', 'barrage', 'Scrapper\'s Grit', 'atkAura');
export const expSkillOf = (heroId: string) => EXP_SKILLS[heroId] ?? FALLBACK_SKILL;

export const EXP_SKILL_MAX = 10;
/** Sortie Manuals to go from level N to N+1 (index = current level). */
export const EXP_SKILL_COST = [0, 8, 16, 30, 50, 80, 120, 170, 240, 330];
const ULT_BASE: Record<UltKind, [number, number]> = {
  // [% at level 1, extra % per level]
  shockwave: [120, 14], shield: [28, 3], barrage: [70, 8], stun: [160, 16], repair: [150, 16], pierce: [380, 40], rally: [25, 3],
};
const PASSIVE_BASE: Record<PassiveKind, [number, number]> = {
  lowArmor: [25, 3], bossCrit: [12, 1.5], atkAura: [4, 0.6], hpAura: [5, 0.7], energy: [15, 2], execute: [25, 3], thorns: [12, 1.5], regen: [10, 1.2],
};
const RARITY_MULT = { rare: 1, epic: 1.12, mythic: 1.25 } as const;
export const ultPct = (kind: UltKind, level: number, rarity: keyof typeof RARITY_MULT) => Math.round((ULT_BASE[kind][0] + ULT_BASE[kind][1] * (level - 1)) * RARITY_MULT[rarity]);
export const passivePct = (kind: PassiveKind, level: number, rarity: keyof typeof RARITY_MULT) => Math.round((PASSIVE_BASE[kind][0] + PASSIVE_BASE[kind][1] * (level - 1)) * RARITY_MULT[rarity] * 10) / 10;

// ---------------- Idle Salvage Pod ----------------
export const SALVAGE_CAP_HOURS = 12;
export const FAST_SALVAGE_HOURS = 2;
/** Crystals for each extra Fast Salvage after the free one; the list's length is the daily limit of paid ones. */
export const FAST_SALVAGE_CRYSTALS = [50, 100, 150, 200, 300];
export interface SalvageRate { heroXp: number; expManuals: number; blueprints: number; bag: ResourceBag }
/** Per minute, from the deepest stage cleared. heroXp is counted in Combat Manuals (100 hero XP each). */
export function salvagePerMinute(g: number): SalvageRate {
  if (g <= 0) return { heroXp: 0, expManuals: 0, blueprints: 0, bag: {} };
  return {
    heroXp: (1 + g / 8) / 60,
    expManuals: (0.6 + g / 18) / 60,
    blueprints: (0.3 + g / 36) / 60,
    bag: { obsidian: (130 + g * 42) / 60, ventgas: (100 + g * 34) / 60, rations: (100 + g * 30) / 60, orichalcum: (g * 2.6) / 60 },
  };
}

// ---------------- Gear Blueprints ----------------
/** Blueprints to forge one gear piece into the Armory; its level grows with the deepest chapter reached. */
export const FORGE_BLUEPRINTS = 30;
export const forgeLevel = (g: number) => Math.min(70, 4 + chapterOf(Math.max(1, g)) * 6);

// ---------------- Depth Milestones ----------------
export const MILESTONE_EVERY = 10;
export interface Milestone { g: number; label: string; free: Grant[]; pass: Grant[] }
const MYTHICS = ['caspian', 'korrath', 'gideon', 'nerissa', 'vex'];
export function milestone(g: number): Milestone {
  const i = g / MILESTONE_EVERY; // 1, 2, 3 …
  const free: Grant[] = [{ type: 'crystals', amount: 100 + i * 20 }, { type: 'combatManuals', amount: 10 + i * 4 }];
  if (i % 2 === 0) free.push({ type: 'silverKeys', amount: 1 + Math.floor(i / 6) });
  // BioTags: 2 Veteran at most milestones, 1 Apex every fifth.
  free.push({ type: 'tagDraw', rarity: i % 5 === 0 ? 'mythic' : 'epic', amount: i % 5 === 0 ? 1 : 2 });
  const pass: Grant[] = [
    { type: 'bioSignatures', heroId: MYTHICS[(i - 1) % MYTHICS.length], amount: 3 },
    { type: 'gearChest', level: Math.min(80, 10 + i * 4) },
    { type: 'expManuals', amount: 20 + i * 6 },
    { type: 'skillManuals', amount: 3 + Math.floor(i / 2) },
  ];
  return { g, label: stageLabel(g), free, pass };
}
/** Milestones up to and including the one after `upto`. */
export const milestonesThrough = (upto: number) => Array.from({ length: Math.floor(upto / MILESTONE_EVERY) + 1 }, (_, i) => milestone((i + 1) * MILESTONE_EVERY));

/** Losses in a row on the same boss node before the game suggests ways to grow stronger. Never a lock. */
export const UPGRADE_HINT_LOSSES = 2;
