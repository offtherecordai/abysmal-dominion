import type { ResourceBag } from './resources';
import type { Squad } from './troops';
import type { Grant } from '../monetization/catalog';

// ---------------- Multi-stage Trench Expedition ----------------
export interface ExpeditionStage { stage: number; name: string; boss: boolean; enemy: Squad; tier: number; firstClear: Grant[]; idlePerHour: ResourceBag }

const STAGE_NAMES = ['Kelp Shallows', 'Vent Fields', 'Brine Pools', 'Glyph Causeway', 'Drowned Colonnade', 'Ember Rift', 'Pressure Shelf', 'Sanctum Approach'];
const BOSSES = ['Lantern-Eel Matriarch', 'Brine-Shell Colossus', 'Carved Sentinel', 'Trench Leviathan', 'Sanctum Colossus'];

export function expeditionStage(n: number): ExpeditionStage {
  const boss = n % 5 === 0;
  const p = 30 * Math.pow(1.17, n - 1) * (boss ? 1.6 : 1);
  const enemy: Squad = { ironclad: Math.round(p * 0.4), rifleman: Math.round(p * 0.35), sapper: Math.round(p * 0.25) };
  const tier = Math.min(5, 1 + Math.floor(n / 12));
  const firstClear: Grant[] = boss
    ? [{ type: 'gems', amount: 60 + n * 4 }, { type: n % 10 === 0 ? 'goldKeys' : 'silverKeys', amount: 1 }, { type: 'heroShards', heroId: 'universal', amount: 3 + Math.floor(n / 10) }]
    : [{ type: 'resources', bag: { obsidian: 300 * n, ventgas: 240 * n } }, { type: 'speedupMinutes', amount: 5 }];
  return {
    stage: n, boss,
    name: boss ? BOSSES[(n / 5 - 1) % BOSSES.length] : `${STAGE_NAMES[Math.floor((n - 1) / 5) % STAGE_NAMES.length]} ${((n - 1) % 5) + 1}`,
    enemy, tier, firstClear,
    idlePerHour: { obsidian: 120 + n * 40, ventgas: 100 + n * 35, rations: 100 + n * 30, orichalcum: Math.floor(n * 2.5) },
  };
}
export const IDLE_CAP_HOURS = 12;

// ---------------- World beasts & guardian rallies ----------------
export interface BeastDef { id: string; name: string; kind: 'beast' | 'guardian'; level: number; enemy: Squad; tier: number; stamina: number; rally: boolean; reward: Grant[]; sprite: string }
export const BEASTS: BeastDef[] = [
  { id: 'eel1', name: 'Lantern-Eel Shoal', kind: 'beast', level: 1, enemy: { ironclad: 0, rifleman: 22, sapper: 26 }, tier: 1, stamina: 8, rally: false,
    reward: [{ type: 'resources', bag: { rations: 900, ventgas: 500 } }], sprite: 'beast_eel' },
  { id: 'crab3', name: 'Brine-Shell Crab', kind: 'beast', level: 3, enemy: { ironclad: 80, rifleman: 14, sapper: 12 }, tier: 1, stamina: 10, rally: false,
    reward: [{ type: 'resources', bag: { obsidian: 2500, orichalcum: 120 } }], sprite: 'beast_crab' },
  { id: 'lev6', name: 'Trench Leviathan', kind: 'beast', level: 6, enemy: { ironclad: 200, rifleman: 160, sapper: 150 }, tier: 2, stamina: 12, rally: false,
    reward: [{ type: 'resources', bag: { obsidian: 8000, ventgas: 8000, orichalcum: 600 } }, { type: 'skillManuals', amount: 3 }], sprite: 'beast_leviathan' },
  { id: 'sentinel', name: 'Carved Sentinel (Rally)', kind: 'guardian', level: 8, enemy: { ironclad: 600, rifleman: 420, sapper: 300 }, tier: 2, stamina: 15, rally: true,
    reward: [{ type: 'relicEssence', amount: 20 }, { type: 'heroShards', heroId: 'universal', amount: 8 }, { type: 'silverKeys', amount: 2 }], sprite: 'guardian_sentinel' },
  { id: 'colossus', name: 'Sanctum Colossus (Rally)', kind: 'guardian', level: 12, enemy: { ironclad: 1600, rifleman: 1200, sapper: 1000 }, tier: 3, stamina: 15, rally: true,
    reward: [{ type: 'relicEssence', amount: 60 }, { type: 'goldKeys', amount: 1 }, { type: 'skillManuals', amount: 10 }], sprite: 'guardian_colossus' },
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
      enemy: { ironclad: Math.round(per * 0.4), rifleman: Math.round(per * 0.35), sapper: Math.round(per * 0.25) }, tier: 1, stamina: kind === '24h' ? 20 : 10,
      reward: kind === '24h'
        ? [{ type: 'gems', amount: 120 }, { type: 'goldKeys', amount: 1 }, { type: 'speedupMinutes', amount: 60 }]
        : [{ type: 'gems', amount: 20 + i * 15 }, { type: 'resources', bag: { orichalcum: 150 + i * 120 } }, { type: 'speedupMinutes', amount: 15 }],
    };
  });
}

// ---------------- Login streak (7-day cycle, resets if a day is missed) ----------------
export const LOGIN_REWARDS: Grant[][] = [
  [{ type: 'gems', amount: 50 }, { type: 'speedupMinutes', amount: 30 }],
  [{ type: 'silverKeys', amount: 2 }],
  [{ type: 'resources', bag: { orichalcum: 500 } }, { type: 'stamina', amount: 40 }],
  [{ type: 'gems', amount: 100 }, { type: 'skillManuals', amount: 5 }],
  [{ type: 'speedupMinutes', amount: 180 }],
  [{ type: 'relicEssence', amount: 15 }, { type: 'silverKeys', amount: 3 }],
  [{ type: 'goldKeys', amount: 2 }, { type: 'gems', amount: 300 }],
];

// ---------------- Chapter quests ----------------
export type StatKey = 'troopsTrained' | 'beastsKilled' | 'recruits' | 'buildsCompleted' | 'researchCompleted' | 'rallies' | 'tilesCaptured' | 'arenaWins' | 'bountiesDone' | 'staminaSpent' | 'helpsRequested' | 'gearUpgrades';
export type QuestGoal =
  | { kind: 'obelisk'; level: number } | { kind: 'building'; building: string; level: number } | { kind: 'stat'; stat: StatKey; count: number }
  | { kind: 'stage'; stage: number } | { kind: 'heroStars'; stars: number } | { kind: 'power'; power: number };
export interface QuestDef { id: string; text: string; goal: QuestGoal; reward: Grant[] }
export interface ChapterDef { n: number; title: string; quests: QuestDef[]; chest: Grant[] }

const q = (id: string, text: string, goal: QuestGoal, reward: Grant[]): QuestDef => ({ id, text, goal, reward });
export const CHAPTERS: ChapterDef[] = [
  { n: 1, title: 'Ignition', chest: [{ type: 'gems', amount: 200 }, { type: 'goldKeys', amount: 1 }], quests: [
    q('c1a', 'Upgrade the Obelisk to Lv 2', { kind: 'obelisk', level: 2 }, [{ type: 'speedupMinutes', amount: 15 }]),
    q('c1b', 'Upgrade the Thermal Furnace to Lv 2', { kind: 'building', building: 'furnace', level: 2 }, [{ type: 'resources', bag: { ventgas: 1500 } }]),
    q('c1c', 'Train 40 troops', { kind: 'stat', stat: 'troopsTrained', count: 40 }, [{ type: 'resources', bag: { rations: 1500 } }]),
    q('c1d', 'Clear Expedition stage 2', { kind: 'stage', stage: 2 }, [{ type: 'silverKeys', amount: 1 }]),
    q('c1e', 'Recruit a hero', { kind: 'stat', stat: 'recruits', count: 1 }, [{ type: 'gems', amount: 50 }]),
  ] },
  { n: 2, title: 'Holding the Line', chest: [{ type: 'gems', amount: 300 }, { type: 'goldKeys', amount: 1 }, { type: 'speedupMinutes', amount: 120 }], quests: [
    q('c2a', 'Upgrade the Obelisk to Lv 5', { kind: 'obelisk', level: 5 }, [{ type: 'speedupMinutes', amount: 60 }]),
    q('c2b', 'Build an Orichalcum Foundry', { kind: 'building', building: 'foundry', level: 1 }, [{ type: 'resources', bag: { orichalcum: 400 } }]),
    q('c2c', 'Defeat 3 world beasts', { kind: 'stat', stat: 'beastsKilled', count: 3 }, [{ type: 'stamina', amount: 30 }]),
    q('c2d', 'Clear Expedition stage 5 (boss)', { kind: 'stage', stage: 5 }, [{ type: 'gems', amount: 80 }]),
    q('c2e', 'Request Alliance Help 2 times', { kind: 'stat', stat: 'helpsRequested', count: 2 }, [{ type: 'speedupMinutes', amount: 30 }]),
  ] },
  { n: 3, title: 'Brass Horizon', chest: [{ type: 'gems', amount: 500 }, { type: 'goldKeys', amount: 2 }, { type: 'relicEssence', amount: 20 }], quests: [
    q('c3a', 'Reach Dome Tier 2 (Obelisk Lv 6)', { kind: 'obelisk', level: 6 }, [{ type: 'speedupMinutes', amount: 120 }]),
    q('c3b', 'Build the Tide Archive', { kind: 'building', building: 'archive', level: 1 }, [{ type: 'resources', bag: { orichalcum: 600 } }]),
    q('c3c', 'Complete 3 research', { kind: 'stat', stat: 'researchCompleted', count: 3 }, [{ type: 'skillManuals', amount: 5 }]),
    q('c3d', 'Ascend any hero to 2★', { kind: 'heroStars', stars: 2 }, [{ type: 'heroShards', heroId: 'universal', amount: 10 }]),
    q('c3e', 'Win 2 Arena battles', { kind: 'stat', stat: 'arenaWins', count: 2 }, [{ type: 'gems', amount: 100 }]),
    q('c3f', 'Join a Guardian rally', { kind: 'stat', stat: 'rallies', count: 1 }, [{ type: 'relicEssence', amount: 10 }]),
  ] },
  { n: 4, title: 'Into the Sanctuary', chest: [{ type: 'gems', amount: 800 }, { type: 'goldKeys', amount: 3 }], quests: [
    q('c4a', 'Upgrade the Obelisk to Lv 11 (Dome Tier 3)', { kind: 'obelisk', level: 11 }, [{ type: 'speedupMinutes', amount: 480 }]),
    q('c4b', 'Restore the Ancient Temple Arch', { kind: 'building', building: 'temple', level: 1 }, [{ type: 'relicEssence', amount: 30 }]),
    q('c4c', 'Reach 25,000 power', { kind: 'power', power: 25000 }, [{ type: 'gems', amount: 200 }]),
    q('c4d', 'Clear Expedition stage 20', { kind: 'stage', stage: 20 }, [{ type: 'goldKeys', amount: 1 }]),
  ] },
];

// ---------------- Daily quests (activity points) ----------------
export interface DailyDef { id: string; text: string; stat: StatKey; count: number; points: number }
export const DAILY_QUESTS: DailyDef[] = [
  { id: 'd_build', text: 'Complete 2 constructions', stat: 'buildsCompleted', count: 2, points: 20 },
  { id: 'd_train', text: 'Train 50 troops', stat: 'troopsTrained', count: 50, points: 20 },
  { id: 'd_beast', text: 'Defeat 2 beasts', stat: 'beastsKilled', count: 2, points: 20 },
  { id: 'd_stamina', text: 'Spend 40 stamina', stat: 'staminaSpent', count: 40, points: 20 },
  { id: 'd_recruit', text: 'Recruit 1 hero', stat: 'recruits', count: 1, points: 10 },
  { id: 'd_bounty', text: 'Complete 1 bounty', stat: 'bountiesDone', count: 1, points: 10 },
  { id: 'd_help', text: 'Request Alliance Help', stat: 'helpsRequested', count: 1, points: 10 },
];
export const DAILY_MILESTONES: { points: number; reward: Grant[] }[] = [
  { points: 20, reward: [{ type: 'speedupMinutes', amount: 15 }] },
  { points: 40, reward: [{ type: 'stamina', amount: 20 }] },
  { points: 60, reward: [{ type: 'silverKeys', amount: 1 }] },
  { points: 80, reward: [{ type: 'gems', amount: 60 }] },
  { points: 100, reward: [{ type: 'goldKeys', amount: 1 }, { type: 'relicEssence', amount: 5 }] },
];

// ---------------- Timed server events ----------------
export type EventId = 'trench_kill' | 'mobilization' | 'throne_clash';
export interface ServerEventDef { id: EventId; name: string; blurb: string; periodHours: number; durationHours: number; offsetHours: number; scoring: string; tiers: { points: number; reward: Grant[] }[] }
export const SERVER_EVENTS: ServerEventDef[] = [
  { id: 'trench_kill', name: 'Trench Kill Event', blurb: 'Slay beasts, bounties and rival troops. Top killers earn Gold Keys.', periodHours: 72, durationHours: 48, offsetHours: 0,
    scoring: '10 pts per beast/bounty · 1 pt per enemy troop defeated',
    tiers: [{ points: 50, reward: [{ type: 'speedupMinutes', amount: 60 }] }, { points: 200, reward: [{ type: 'silverKeys', amount: 3 }] }, { points: 600, reward: [{ type: 'goldKeys', amount: 1 }] }, { points: 1500, reward: [{ type: 'goldKeys', amount: 2 }, { type: 'gems', amount: 300 }] }] },
  { id: 'mobilization', name: 'Alliance Mobilization', blurb: 'Every build, research and training batch scores for Brass Tide.', periodHours: 168, durationHours: 96, offsetHours: 0,
    scoring: '20 pts per build · 25 per research · 1 per 5 troops trained',
    tiers: [{ points: 60, reward: [{ type: 'resources', bag: { orichalcum: 800 } }] }, { points: 250, reward: [{ type: 'speedupMinutes', amount: 240 }] }, { points: 700, reward: [{ type: 'relicEssence', amount: 40 }] }, { points: 1600, reward: [{ type: 'goldKeys', amount: 2 }] }] },
  { id: 'throne_clash', name: 'Sanctum Throne Clash', blurb: 'Weekend war over the Central Sanctum. Capture vents and lead rallies.', periodHours: 168, durationHours: 48, offsetHours: 120,
    scoring: '100 pts per territory captured · 60 per rally',
    tiers: [{ points: 100, reward: [{ type: 'gems', amount: 150 }] }, { points: 400, reward: [{ type: 'goldKeys', amount: 1 }] }, { points: 1000, reward: [{ type: 'goldKeys', amount: 3 }, { type: 'relicEssence', amount: 80 }] }] },
];

// ---------------- Thermal surges ----------------
export const SURGE = { periodHours: 6, durationMin: 45, warningMin: 20, firstAfterMin: 25 } as const;
export const SURGE_NAMES = ['Abyssal Surge', 'Cold-Current Event'] as const;
