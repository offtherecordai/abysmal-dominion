import type { ResourceBag } from './resources';
import type { Squad } from './troops';
import type { Grant } from '../monetization/catalog';

// ---------------- Multi-stage Sub-Level Push ----------------
export interface SublevelStage { stage: number; name: string; boss: boolean; enemy: Squad; tier: number; firstClear: Grant[]; idlePerHour: ResourceBag }

const STAGE_NAMES = ['Kelp Shallows', 'Vent Fields', 'Brine Pools', 'Glyph Causeway', 'Drowned Colonnade', 'Ember Rift', 'Pressure Shelf', 'Citadel Approach'];
const BOSSES = ['Lantern-Eel Matriarch', 'Brine-Shell Colossus', 'Abyssal Sentinel', 'Trench Hydra', 'Trench Colossus'];

export function sublevelStage(n: number): SublevelStage {
  const boss = n % 5 === 0;
  const p = 30 * Math.pow(1.17, n - 1) * (boss ? 1.6 : 1);
  const enemy: Squad = { ironclad: Math.round(p * 0.4), rifleman: Math.round(p * 0.35), sapper: Math.round(p * 0.25), rally: 0 };
  const tier = Math.min(5, 1 + Math.floor(n / 12));
  const firstClear: Grant[] = boss
    ? [{ type: 'crystals', amount: 60 + n * 4 }, { type: n % 10 === 0 ? 'goldKeys' : 'silverKeys', amount: 1 }, { type: 'tagDraw', rarity: 'rare', amount: 3 }]
    : [{ type: 'resources', bag: { obsidian: 300 * n, ventgas: 240 * n } }, { type: 'acceleratorMinutes', amount: 5 }];
  return {
    stage: n, boss,
    name: boss ? BOSSES[(n / 5 - 1) % BOSSES.length] : `${STAGE_NAMES[Math.floor((n - 1) / 5) % STAGE_NAMES.length]} ${((n - 1) % 5) + 1}`,
    enemy, tier, firstClear,
    idlePerHour: { obsidian: 120 + n * 40, ventgas: 100 + n * 35, rations: 100 + n * 30, orichalcum: Math.floor(n * 2.5) },
  };
}
export const IDLE_CAP_HOURS = 12;

// ---------------- Leviathans (solo hunts) & Trench Krakens (rallies) ----------------
/**
 * A storm boss: it only surfaces while the Abyssal Pressure Storm is overhead (core/spawns.ts) and fights with one
 * signature ability. `debuff` weakens the attacking fleet for that battle; `selfHpPct` thickens the boss's own hull;
 * `snareMs` holds a beaten fleet in its jaws that much longer before it limps home; `still` roots it to the seabed (lore only: every monster now holds its spot on the map).
 */
export interface StormBoss {
  title: string; ability: string; note: string; lore: string;
  debuff?: { attackPct?: number; defensePct?: number; hpPct?: number };
  selfHpPct?: number; snareMs?: number; still?: boolean;
}
export interface SeaMonsterDef { id: string; name: string; kind: 'monster' | 'guardian'; level: number; enemy: Squad; tier: number; stamina: number; rally: boolean; reward: Grant[]; sprite: string; storm?: StormBoss }
export const SEA_MONSTERS: SeaMonsterDef[] = [
  { id: 'eel1', name: 'Lantern Eel Shoal', kind: 'monster', level: 1, enemy: { ironclad: 0, rifleman: 22, sapper: 26, rally: 0 }, tier: 1, stamina: 8, rally: false,
    reward: [{ type: 'resources', bag: { rations: 900, ventgas: 500 } }, { type: 'relicEssence', amount: 1 }], sprite: 'beast_eel' },
  { id: 'crab3', name: 'Brine-Shell Crab', kind: 'monster', level: 3, enemy: { ironclad: 80, rifleman: 14, sapper: 12, rally: 0 }, tier: 1, stamina: 10, rally: false,
    reward: [{ type: 'resources', bag: { obsidian: 2500, orichalcum: 120 } }, { type: 'relicEssence', amount: 2 }], sprite: 'map/beast_crab.png' },
  { id: 'angler4', name: 'Abyssal Angler', kind: 'monster', level: 4, enemy: { ironclad: 40, rifleman: 70, sapper: 60, rally: 0 }, tier: 1, stamina: 10, rally: false,
    reward: [{ type: 'resources', bag: { ventgas: 4000, rations: 3000, orichalcum: 250 } }, { type: 'relicEssence', amount: 3 }], sprite: 'map/beast_angler.png' },
  { id: 'wyrm5', name: 'Vent-Crawler Wyrm', kind: 'monster', level: 5, enemy: { ironclad: 120, rifleman: 70, sapper: 100, rally: 0 }, tier: 2, stamina: 11, rally: false,
    reward: [{ type: 'resources', bag: { ventgas: 6000, obsidian: 3000, orichalcum: 400 } }, { type: 'skillManuals', amount: 1 }, { type: 'relicEssence', amount: 5 }], sprite: 'map/beast_wyrm.png' },
  { id: 'lev6', name: 'Trench Hydra', kind: 'monster', level: 6, enemy: { ironclad: 200, rifleman: 160, sapper: 150, rally: 0 }, tier: 2, stamina: 12, rally: false,
    reward: [{ type: 'resources', bag: { obsidian: 8000, ventgas: 8000, orichalcum: 600 } }, { type: 'skillManuals', amount: 3 }, { type: 'relicEssence', amount: 8 }], sprite: 'beast_leviathan' },
  { id: 'sentinel', name: 'Abyssal Sentinel', kind: 'guardian', level: 8, enemy: { ironclad: 600, rifleman: 420, sapper: 300, rally: 0 }, tier: 2, stamina: 15, rally: true,
    reward: [{ type: 'relicEssence', amount: 20 }, { type: 'blankTags', rarity: 'rare', amount: 3 }, { type: 'silverKeys', amount: 2 }], sprite: 'guardian_sentinel' },
  { id: 'colossus', name: 'Trench Colossus', kind: 'guardian', level: 12, enemy: { ironclad: 1600, rifleman: 1200, sapper: 1000, rally: 0 }, tier: 3, stamina: 15, rally: true,
    reward: [{ type: 'relicEssence', amount: 60 }, { type: 'goldKeys', amount: 1 }, { type: 'skillManuals', amount: 10 }], sprite: 'guardian_colossus' },
  // ---- Storm bosses: on the Trench Map only while the Abyssal Pressure Storm is overhead ----
  { id: 'anemone', name: 'The Iron-Trap Anemone', kind: 'monster', level: 5, enemy: { ironclad: 150, rifleman: 40, sapper: 60, rally: 0 }, tier: 2, stamina: 11, rally: false,
    reward: [{ type: 'resources', bag: { ventgas: 6000, rations: 5000 } }, { type: 'relicEssence', amount: 7 }, { type: 'combatManuals', amount: 10 }, { type: 'fuelCells', amount: 1 }], sprite: 'boss_iron_trap_anemone',
    storm: { title: 'Stationary Predator', ability: 'Snare', note: 'Ambush predator. A fleet it beats is held in its jaws for 5 minutes before limping home.', snareMs: 5 * 60_000, still: true,
      lore: 'Rooted in the wreck fields, its jagged petals close like snare jaws on anything that drifts near. The cyan glow at its core is the last thing a careless Scout sub sees.' } },
  { id: 'maw', name: 'The Maw-Cluster', kind: 'monster', level: 7, enemy: { ironclad: 60, rifleman: 260, sapper: 240, rally: 0 }, tier: 2, stamina: 12, rally: false,
    reward: [{ type: 'resources', bag: { obsidian: 9000, ventgas: 9000, orichalcum: 700 } }, { type: 'relicEssence', amount: 10 }, { type: 'combatManuals', amount: 14 }, { type: 'fuelCells', amount: 1 }], sprite: 'boss_maw_cluster',
    storm: { title: 'Trench Horror', ability: 'Rending Bites', note: 'High damage. Its many bites leave hulls bleeding: your fleet fights at -15% defense.', debuff: { defensePct: -15 },
      lore: 'An eel of nothing but mouths: dozens of fused, gaping orifices ringed with brass and dark-iron teeth, each one hungry on its own account.' } },
  { id: 'void', name: 'The Gluttonous Void', kind: 'monster', level: 9, enemy: { ironclad: 320, rifleman: 200, sapper: 160, rally: 0 }, tier: 2, stamina: 13, rally: false,
    reward: [{ type: 'resources', bag: { ventgas: 14000, rations: 12000, orichalcum: 1000 } }, { type: 'relicEssence', amount: 14 }, { type: 'combatManuals', amount: 18 }, { type: 'fuelCells', amount: 1 }], sprite: 'boss_gluttonous_void',
    storm: { title: 'Amorphous Devourer', ability: 'Engulf', note: 'Swallows a submarine whole and dissolves it slowly: your fleet fights at -12% hull strength.', debuff: { hpPct: -12 },
      lore: 'A drifting, half-clear mass of cyan and violet digestive pools. Melted brass and whole wrecks hang inside it, still coming apart.' } },
  { id: 'carrion', name: 'The Carrion-Crab', kind: 'guardian', level: 10, enemy: { ironclad: 1100, rifleman: 380, sapper: 320, rally: 0 }, tier: 2, stamina: 15, rally: true,
    reward: [{ type: 'relicEssence', amount: 35 }, { type: 'blankTags', rarity: 'epic', amount: 2 }, { type: 'combatManuals', amount: 30 }, { type: 'fuelCells', amount: 1 }], sprite: 'boss_carrion_crab',
    storm: { title: 'Salvaged Monstrosity', ability: 'Sever', note: 'Armored tank. Its blades shear weapon mounts off submarines: your fleet fights at -15% attack.', debuff: { attackPct: -15 },
      lore: 'Its shell is a scrapyard of crushed mini-sub hulls and armor plate, and the barbed tentacles beneath end in salvaged blades.' } },
  { id: 'synapse', name: 'The Chained Synapse', kind: 'guardian', level: 13, enemy: { ironclad: 1500, rifleman: 1300, sapper: 1100, rally: 0 }, tier: 3, stamina: 15, rally: true,
    reward: [{ type: 'relicEssence', amount: 70 }, { type: 'goldKeys', amount: 1 }, { type: 'combatManuals', amount: 40 }, { type: 'fuelCells', amount: 2 }], sprite: 'boss_chained_synapse',
    storm: { title: 'Colonial Abomination', ability: 'Mind-Haze', note: 'High HP (+25% hull). Its Mind-Haze aura clouds targeting: your fleet fights at -10% attack.', debuff: { attackPct: -10 }, selfHpPct: 25,
      lore: 'A floating fortress of thousands of interlocked armored segments and living wire, studded with the empty diving-bell helmets of those who came too close.' } },
];

// ---------------- Rotating bounties (8h / 24h) ----------------
export interface BountyDef { id: string; window: '8h' | '24h'; name: string; enemy: Squad; tier: number; stamina: number; reward: Grant[] }
const BOUNTY_TARGETS = ['Rogue Salvager Crew', 'Black-Smoker Raiders', 'Feral Pressure Hounds', 'Mutineer Sub Pack', 'Glass-Fang Swarm', 'Bitumen Smugglers'];
export function bountiesFor(windowIndex: number, kind: '8h' | '24h', power: number): BountyDef[] {
  const n = kind === '8h' ? 3 : 1;
  return Array.from({ length: n }, (_, i) => {
    const seed = (windowIndex * 7919 + i * 104729 + (kind === '24h' ? 31337 : 0)) >>> 0;
    const scale = (kind === '24h' ? 1.15 : 0.55 + 0.2 * i) * Math.max(400, power);
    const per = scale / 75;
    return {
      id: `${kind}-${windowIndex}-${i}`, window: kind, name: BOUNTY_TARGETS[seed % BOUNTY_TARGETS.length] + (kind === '24h' ? ' (Elite)' : ''),
      enemy: { ironclad: Math.round(per * 0.4), rifleman: Math.round(per * 0.35), sapper: Math.round(per * 0.25), rally: 0 }, tier: 1, stamina: kind === '24h' ? 20 : 10,
      reward: kind === '24h'
        ? [{ type: 'crystals', amount: 120 }, { type: 'goldKeys', amount: 1 }, { type: 'acceleratorMinutes', amount: 60 }]
        : [{ type: 'crystals', amount: 20 + i * 15 }, { type: 'resources', bag: { orichalcum: 150 + i * 120 } }, { type: 'acceleratorMinutes', amount: 15 }],
    };
  });
}

// ---------------- Login streak (7-day cycle, resets if a day is missed) ----------------
export const LOGIN_REWARDS: Grant[][] = [
  [{ type: 'crystals', amount: 50 }, { type: 'acceleratorMinutes', amount: 30 }],
  [{ type: 'silverKeys', amount: 2 }],
  [{ type: 'resources', bag: { orichalcum: 500 } }, { type: 'stamina', amount: 40 }],
  [{ type: 'crystals', amount: 100 }, { type: 'skillManuals', amount: 5 }],
  [{ type: 'acceleratorMinutes', amount: 180 }],
  [{ type: 'relicEssence', amount: 15 }, { type: 'silverKeys', amount: 3 }],
  [{ type: 'goldKeys', amount: 2 }, { type: 'crystals', amount: 300 }],
];

// ---------------- Chapter quests ----------------
export type StatKey = 'troopsTrained' | 'monstersKilled' | 'recruits' | 'buildsCompleted' | 'researchCompleted' | 'rallies' | 'cellsCaptured' | 'crucibleWins' | 'bountiesDone' | 'staminaSpent' | 'helpsRequested' | 'gearUpgrades' | 'raidsWon'
  /** Sonar Scans and SWEEPs, dredging squads sent, Sunken Freighters dispatched, Hero promotions (BioTags spent). */
  | 'scans' | 'dredges' | 'freighters' | 'promotions'
  /** Daily missions: AFK Salvage claims, Depths battles won, Sonar Intel missions done, research started, Covenant Tech donations. */
  | 'salvageClaims' | 'depthsWins' | 'intelDone' | 'researchStarted' | 'techDonations'
  /** The opening arc: castaways rescued, hand-piloted dives (Abyssal Navigator), beasts slain (Leviathan Assault). */
  | 'rescues' | 'pilotRuns' | 'beastsSlain';
export type QuestGoal =
  | { kind: 'magmacore'; level: number } | { kind: 'building'; building: string; level: number } | { kind: 'stat'; stat: StatKey; count: number }
  | { kind: 'stage'; stage: number } | { kind: 'heroStars'; stars: number } | { kind: 'power'; power: number };
export interface QuestDef { id: string; text: string; goal: QuestGoal; reward: Grant[] }
export interface ChapterDef { n: number; title: string; lore?: string; quests: QuestDef[]; chest: Grant[] }

const q = (id: string, text: string, goal: QuestGoal, reward: Grant[]): QuestDef => ({ id, text, goal, reward });
export const CHAPTERS: ChapterDef[] = [
  { n: 1, lore: 'Deck lights fail one by one. The Magma Core is cold and the crew half-frozen: restore the heat, then bring the lost ones home.', title: 'Ignition', chest: [{ type: 'heroUnlock', heroId: 'orin' }, { type: 'crystals', amount: 200 }, { type: 'goldKeys', amount: 1 }], quests: [
    q('c1a', 'Magma Core Lv. 2', { kind: 'magmacore', level: 2 }, [{ type: 'acceleratorMinutes', amount: 15 }]),
    q('c1r', 'Rescue the castaways (Crew · Distress beacon)', { kind: 'stat', stat: 'rescues', count: 1 }, [{ type: 'resources', bag: { rations: 2000 } }]),
    q('c1b', 'Thermal Exchanger Lv. 2', { kind: 'building', building: 'exchanger', level: 2 }, [{ type: 'resources', bag: { ventgas: 1500 } }]),
    q('c1c', 'Train Troops', { kind: 'stat', stat: 'troopsTrained', count: 20 }, [{ type: 'resources', bag: { rations: 1500 } }]),
    q('c1d', 'Sub-Level 1-2', { kind: 'stage', stage: 2 }, [{ type: 'silverKeys', amount: 1 }]),
    q('c1e', 'Sonar Relay Scan', { kind: 'stat', stat: 'recruits', count: 1 }, [{ type: 'crystals', amount: 50 }]),
  ] },
  { n: 2, lore: 'The glow has woken the trench. Learn to pilot by hand, face what hunts in the dark, and find others who hold the deep.', title: 'Holding the Line', chest: [{ type: 'crystals', amount: 300 }, { type: 'goldKeys', amount: 1 }, { type: 'acceleratorMinutes', amount: 120 }], quests: [
    q('c2a', 'Magma Core Lv. 5', { kind: 'magmacore', level: 5 }, [{ type: 'acceleratorMinutes', amount: 60 }]),
    q('c2b', 'Alloy Smeltery', { kind: 'building', building: 'smeltery', level: 1 }, [{ type: 'resources', bag: { orichalcum: 400 } }]),
    q('c2p', 'Pilot a sub by hand (Abyssal Navigator)', { kind: 'stat', stat: 'pilotRuns', count: 1 }, [{ type: 'stamina', amount: 30 }]),
    q('c2k', 'Slay a sea beast (Leviathan Assault)', { kind: 'stat', stat: 'beastsSlain', count: 1 }, [{ type: 'acceleratorMinutes', amount: 45 }]),
    q('c2d', 'Sub-Level 1-5', { kind: 'stage', stage: 5 }, [{ type: 'crystals', amount: 80 }]),
    q('c2e', 'Covenant Help', { kind: 'stat', stat: 'helpsRequested', count: 2 }, [{ type: 'acceleratorMinutes', amount: 30 }]),
  ] },
  { n: 3, lore: 'The salvage holds. Brass ribs rise around you, and the old glyphs on the Magma Core begin to answer.', title: 'Brass Horizon', chest: [{ type: 'crystals', amount: 500 }, { type: 'goldKeys', amount: 2 }, { type: 'relicEssence', amount: 20 }], quests: [
    q('c3a', 'Magma Core Lv. 6', { kind: 'magmacore', level: 6 }, [{ type: 'acceleratorMinutes', amount: 120 }]),
    q('c3b', 'Naval Academy', { kind: 'building', building: 'archive', level: 1 }, [{ type: 'resources', bag: { orichalcum: 600 } }]),
    q('c3c', 'Trench Engineering', { kind: 'stat', stat: 'researchCompleted', count: 3 }, [{ type: 'skillManuals', amount: 5 }]),
    q('c3d', 'Clearance Rank II', { kind: 'heroStars', stars: 2 }, [{ type: 'blankTags', rarity: 'rare', amount: 3 }]),
    q('c3e', 'Crucible Wins', { kind: 'stat', stat: 'crucibleWins', count: 2 }, [{ type: 'crystals', amount: 100 }]),
    q('c3f', 'Kraken Rallies', { kind: 'stat', stat: 'rallies', count: 1 }, [{ type: 'relicEssence', amount: 10 }]),
  ] },
  { n: 4, lore: 'Beyond the dome lie ruins older than the flood. Something sleeps beneath the temple arch.', title: 'Into the Sanctuary', chest: [{ type: 'crystals', amount: 800 }, { type: 'goldKeys', amount: 3 }], quests: [
    q('c4a', 'Magma Core Lv. 11', { kind: 'magmacore', level: 11 }, [{ type: 'acceleratorMinutes', amount: 480 }]),
    q('c4b', 'Ancient Temple Arch', { kind: 'building', building: 'temple', level: 1 }, [{ type: 'relicEssence', amount: 30 }]),
    q('c4c', 'Power 25K', { kind: 'power', power: 25000 }, [{ type: 'crystals', amount: 200 }]),
    q('c4d', 'Sub-Level 1-20', { kind: 'stage', stage: 20 }, [{ type: 'goldKeys', amount: 1 }]),
  ] },
  { n: 5, lore: 'Other commanders have seen your light. In the trench, warmth is wealth, and wealth is a target.', title: 'Rivals in the Dark', chest: [{ type: 'crystals', amount: 1000 }, { type: 'veil', tier: '8h', amount: 1 }, { type: 'goldKeys', amount: 2 }], quests: [
    q('c5a', 'Raid Wins', { kind: 'stat', stat: 'raidsWon', count: 3 }, [{ type: 'acceleratorMinutes', amount: 240 }]),
    q('c5b', 'Pressure Vault Lv. 8', { kind: 'building', building: 'vault', level: 8 }, [{ type: 'resources', bag: { obsidian: 20000 } }]),
    q('c5c', 'Magma Core Lv. 13', { kind: 'magmacore', level: 13 }, [{ type: 'acceleratorMinutes', amount: 480 }]),
    q('c5d', 'Capture Vents', { kind: 'stat', stat: 'cellsCaptured', count: 2 }, [{ type: 'relicEssence', amount: 40 }]),
  ] },
  { n: 6, lore: 'The Covenant Sonar Hall hums. Brass Tide is no longer a crew; it is a fleet.', title: 'Crest of the Tide', chest: [{ type: 'crystals', amount: 1200 }, { type: 'goldKeys', amount: 3 }], quests: [
    q('c6a', 'Covenant Hall Lv. 5', { kind: 'building', building: 'hall', level: 5 }, [{ type: 'acceleratorMinutes', amount: 480 }]),
    q('c6b', 'Kraken Rallies', { kind: 'stat', stat: 'rallies', count: 5 }, [{ type: 'relicEssence', amount: 60 }]),
    q('c6c', 'Covenant Help', { kind: 'stat', stat: 'helpsRequested', count: 20 }, [{ type: 'acceleratorMinutes', amount: 240 }]),
    q('c6d', 'Power 100K', { kind: 'power', power: 100000 }, [{ type: 'crystals', amount: 400 }]),
  ] },
  { n: 7, lore: 'Mirror arrays drink the vent-light and pour it back as gold. The citadel takes shape.', title: 'The Spire Rises', chest: [{ type: 'crystals', amount: 1500 }, { type: 'goldKeys', amount: 4 }, { type: 'relicEssence', amount: 80 }], quests: [
    q('c7a', 'Magma Core Lv. 16', { kind: 'magmacore', level: 16 }, [{ type: 'acceleratorMinutes', amount: 960 }]),
    q('c7b', 'Thermal Mirror Array', { kind: 'building', building: 'mirror', level: 1 }, [{ type: 'resources', bag: { orichalcum: 4000 } }]),
    q('c7c', 'Clearance Rank IV', { kind: 'heroStars', stars: 4 }, [{ type: 'blankTags', rarity: 'epic', amount: 3 }]),
    q('c7d', 'Sub-Level 2-20', { kind: 'stage', stage: 40 }, [{ type: 'goldKeys', amount: 2 }]),
  ] },
  { n: 8, lore: 'Every legion in the trench answers to steel and numbers. Yours must answer to both.', title: 'Iron Tide', chest: [{ type: 'crystals', amount: 1800 }, { type: 'goldKeys', amount: 4 }], quests: [
    q('c8a', 'Train Troops', { kind: 'stat', stat: 'troopsTrained', count: 5000 }, [{ type: 'acceleratorMinutes', amount: 720 }]),
    q('c8b', 'Raid Wins', { kind: 'stat', stat: 'raidsWon', count: 15 }, [{ type: 'veil', tier: '24h', amount: 1 }]),
    q('c8c', 'Crucible Wins', { kind: 'stat', stat: 'crucibleWins', count: 20 }, [{ type: 'crystals', amount: 500 }]),
    q('c8d', 'Power 400K', { kind: 'power', power: 400000 }, [{ type: 'relicEssence', amount: 120 }]),
  ] },
  { n: 9, lore: 'The trench bows to the light of your crown. Only The Sunken Citadel remains unclaimed.', title: 'Sovereign Light', chest: [{ type: 'crystals', amount: 2500 }, { type: 'goldKeys', amount: 6 }], quests: [
    q('c9a', 'Magma Core Lv. 21', { kind: 'magmacore', level: 21 }, [{ type: 'acceleratorMinutes', amount: 1440 }]),
    q('c9b', 'Capture Vents', { kind: 'stat', stat: 'cellsCaptured', count: 6 }, [{ type: 'relicEssence', amount: 150 }]),
    q('c9c', 'Sub-Level 3-20', { kind: 'stage', stage: 60 }, [{ type: 'goldKeys', amount: 3 }]),
  ] },
  { n: 10, lore: 'Beneath The Sunken Citadel the first Magma Core still burns. Whoever holds it holds the trench.', title: 'The First Flame', chest: [{ type: 'crystals', amount: 5000 }, { type: 'goldKeys', amount: 10 }], quests: [
    q('c10a', 'Magma Core Lv. 25', { kind: 'magmacore', level: 25 }, [{ type: 'acceleratorMinutes', amount: 2880 }]),
    q('c10b', 'Power 1.5M', { kind: 'power', power: 1500000 }, [{ type: 'crystals', amount: 1500 }]),
    q('c10c', 'Raid Wins', { kind: 'stat', stat: 'raidsWon', count: 50 }, [{ type: 'relicEssence', amount: 300 }]),
  ] },
];

export const INTRO_LORE = [
  'A thousand fathoms down, the sun is a myth.',
  'Across the Abysmal Trench, old Magma Cores still blaze through the crushing cold—left behind by a fallen empire.',
  'You have salvaged one and sealed a patched pressure dome around it—barely a shelter, barely warm.',
  'Fuel the core. Expand the dome. Launch your submarines and rally your divers and harpooners. Rivals are stirring in the dark, and only one will rise as Lord Abyss.',
];

/** The opening story, one painted panel each (public/sprites/intro/intro_01-08.webp, Art Batch 24). */
export const INTRO_STORY = [
  'A thousand fathoms down, the sun is a myth. One lone Dome still glows on the trench floor.',
  'Deck by deck, the lights fail. Frost creeps across the brass.',
  'At the heart of the Dome, the Magma Core lies cold and dark.',
  'Your crew huddle together in their diving suits, waiting.',
  'You step up to the dead reactor. Someone has to try.',
  'A spark, and the Magma Core roars back to life.',
  'Warmth floods the decks. The Dome breathes again.',
  'But you are not alone. Other Domes glow in the dark, and something vast moves in the deep.',
];

// ---------------- Daily quests (activity points) ----------------
export interface DailyDef { id: string; text: string; stat: StatKey; count: number; points: number }
/**
 * Daily Trench Directives: eight tasks from the loops you already play, reset at 00:00 UTC. Their points (100 in all)
 * fill the Directive Progress Bar, whose chests open at 25, 50, 75 and 100.
 */
export const DAILY_QUESTS: DailyDef[] = [
  { id: 'd_salvage', text: 'Claim AFK Salvage', stat: 'salvageClaims', count: 1, points: 20 },
  { id: 'd_depths', text: 'Clear 2 Depths Battles', stat: 'depthsWins', count: 2, points: 30 },
  { id: 'd_dredge', text: 'Dredge 1 Strata Pocket', stat: 'dredges', count: 1, points: 25 },
  { id: 'd_monster', text: 'Hunt 2 Sea Monsters', stat: 'monstersKilled', count: 2, points: 25 },
  { id: 'd_tech', text: 'Donate to Covenant Tech', stat: 'techDonations', count: 1, points: 20 },
  { id: 'd_train', text: 'Train Troops', stat: 'troopsTrained', count: 50, points: 25 },
  { id: 'd_research', text: 'Start 1 Research', stat: 'researchStarted', count: 1, points: 25 },
  { id: 'd_intel', text: 'Complete 3 Sonar Intel Missions', stat: 'intelDone', count: 3, points: 30 },
  { id: 'd_build', text: 'Dome Upgrades', stat: 'buildsCompleted', count: 2, points: 20 },
  { id: 'd_help', text: 'Covenant Help', stat: 'helpsRequested', count: 1, points: 15 },
];
/** The Activity Progress Bar (0 to 200 points): five chests of Oxygen Canisters, BioTags, Crystals and Hydro-Accelerators. */
export const DAILY_POINTS_MAX = 200;
export const DAILY_MILESTONES: { points: number; reward: Grant[] }[] = [
  { points: 40, reward: [{ type: 'batteryCells', amount: 2 }, { type: 'acceleratorMinutes', amount: 30 }] },
  { points: 80, reward: [{ type: 'tagDraw', rarity: 'rare', amount: 2 }, { type: 'crystals', amount: 30 }] },
  { points: 120, reward: [{ type: 'batteryPacks', amount: 1 }, { type: 'acceleratorMinutes', amount: 60 }, { type: 'silverKeys', amount: 1 }] },
  { points: 160, reward: [{ type: 'tagDraw', rarity: 'epic', amount: 1 }, { type: 'crystals', amount: 60 }] },
  { points: 200, reward: [{ type: 'goldKeys', amount: 1 }, { type: 'batteryPacks', amount: 2 }, { type: 'tagDraw', rarity: 'epic', amount: 2 }, { type: 'pearls', amount: 10 }] },
];

// ---------------- Timed server events ----------------
// When each runs comes from the shared UTC calendar (core/calendar.ts): Brass Tide Mon-Tue, Trench Kill Event Thu-Fri,
// Trench Conquest on Week B Saturdays.
export type EventId = 'trench_kill' | 'mobilization' | 'throne_clash';
export interface ServerEventDef { id: EventId; name: string; blurb: string; scoring: string; tiers: { points: number; reward: Grant[] }[] }
export const SERVER_EVENTS: ServerEventDef[] = [
  { id: 'trench_kill', name: 'Trench Kill Event', blurb: 'Slay Leviathans, Trench Krakens, bounties and rival fleets. Top killers earn Deep-Pulse Relay Beacons.',
    scoring: '10 pts per Leviathan/Kraken/bounty · 1 pt per enemy sub sunk',
    tiers: [{ points: 50, reward: [{ type: 'acceleratorMinutes', amount: 60 }] }, { points: 200, reward: [{ type: 'silverKeys', amount: 3 }] }, { points: 600, reward: [{ type: 'goldKeys', amount: 1 }] }, { points: 1500, reward: [{ type: 'goldKeys', amount: 2 }, { type: 'crystals', amount: 300 }] }] },
  { id: 'mobilization', name: 'Brass Tide', blurb: 'Every build, research and training batch scores for Brass Tide.',
    scoring: '20 pts per build · 25 per research · 1 per 5 subs commissioned',
    tiers: [{ points: 60, reward: [{ type: 'resources', bag: { orichalcum: 800 } }] }, { points: 250, reward: [{ type: 'acceleratorMinutes', amount: 240 }] }, { points: 450, reward: [{ type: 'relicEssence', amount: 40 }] }, { points: 900, reward: [{ type: 'goldKeys', amount: 2 }] }] },
  { id: 'throne_clash', name: 'Trench Conquest', blurb: 'War for the trench: capture vents and ruins and lead rallies, and muster for the Battle Of The Abyss.',
    scoring: '100 pts per territory captured · 60 per rally',
    tiers: [{ points: 100, reward: [{ type: 'crystals', amount: 150 }] }, { points: 300, reward: [{ type: 'goldKeys', amount: 1 }] }, { points: 700, reward: [{ type: 'goldKeys', amount: 3 }, { type: 'relicEssence', amount: 80 }] }] },
];

// ---------------- Thermal surges ----------------
export const SURGE = { periodHours: 6, durationMin: 45, warningMin: 20, firstAfterMin: 25 } as const;
export const SURGE_NAMES = ['Abyssal Surge', 'Cold-Current Event'] as const;
