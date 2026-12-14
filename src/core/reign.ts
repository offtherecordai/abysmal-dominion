/**
 * The reign of Lord Abyss: who was crowned at the end of the last Battle Of The Abyss, and the buffs that follow.
 * Kept free of other game imports so the economy and combat code can read the buffs without an import cycle.
 */
export interface Reign {
  /** Which monthly battle crowned this ruler. */
  cycle: number;
  /** The winning Covenant: 'player' (yours) or a rival Covenant id. */
  covenant: string;
  tag: string; name: string;
  /** The Covenant leader's name: the reigning Lord Abyss. */
  lord: string;
  /** True when you lead the winning Covenant: you are Lord Abyss. */
  you: boolean;
  crownedAt: number;
  /** Their cumulative occupation of The Sunken Citadel in that battle (ms). */
  held: number;
}
export interface LiveBattle {
  /** Who occupies The Sunken Citadel right now ('player', a rival Covenant id, or null for its own wardens). */
  holder: string | null;
  /** Cumulative occupation per Covenant (ms), up to `simAt`. */
  held: Record<string, number>;
  simAt: number; step: number; startAt: number; endAt: number;
  /** The four Relay Towers around the Citadel: who holds each (null: its own wardens). */
  towers?: (string | null)[];
  /** Uncontested hold per Covenant (ms): holding the Citadel while no rival holds a Relay Tower. */
  clean?: Record<string, number>;
  /** Set when a Covenant reached the uncontested-hold target and the battle ended early. */
  decided?: string;
}
export interface CitadelState {
  /** The last monthly battle that has been settled (-1 before the first). */
  cycle: number;
  /** The Battle Of The Abyss in progress, if any. */
  live: LiveBattle | null;
  reign: Reign | null;
  /** Day index of the last Citadel Tribute you claimed. */
  tributeDay: number;
  history: { cycle: number; tag: string; name: string; lord: string }[];
  /** Your Covenant's result in the last battle, until the next one starts. */
  last?: { cycle: number; rank: number; held: number; of: number };
  /** A server commander: the battle, the reign and the decree come from the game server's board (core/citadelreal.ts). */
  real?: boolean;
  /** Real Covenants in the battle, by id (tag, name, leader). */
  names?: Record<string, { tag: string; name: string; leader: string }>;
  /** The Command Panel: today's server-wide decree. */
  decree?: { day: number; kind: Decree };
  /** Cabinet and debuff titles for this reign: who holds each ('player' is you). */
  titles?: { cycle: number; holders: Partial<Record<TitleId, string>> };
  /** Citadel Spoils Chests: the Lord's chests left to award this reign, and the ones you received. */
  spoils?: { cycle: number; left: number; mine: number };
}
export type Decree = 'build' | 'research' | 'train';
export const DECREES: Record<Decree, { name: string; pct: number; text: string }> = {
  build: { name: 'Decree of the Forge', pct: 10, text: 'construction speed' },
  research: { name: 'Decree of the Archive', pct: 15, text: 'research speed' },
  train: { name: 'Decree of the Drydock', pct: 15, text: 'troop training speed' },
};
export type TitleId = 'admiral' | 'engineer' | 'tactician' | 'warden' | 'marked' | 'rusted';
export const TITLES: Record<TitleId, { name: string; kind: ReignBuffKind; pct: number; debuff: boolean }> = {
  admiral: { name: 'Grand Admiral', kind: 'attack', pct: 10, debuff: false },
  engineer: { name: 'Prime Engineer', kind: 'build', pct: 10, debuff: false },
  tactician: { name: 'Master Tactician', kind: 'research', pct: 10, debuff: false },
  warden: { name: 'Trench Warden', kind: 'gather', pct: 15, debuff: false },
  marked: { name: 'Marked Target', kind: 'hp', pct: -10, debuff: true },
  rusted: { name: 'Rusted Hull', kind: 'march', pct: -15, debuff: true },
};
export const TITLE_IDS = Object.keys(TITLES) as TitleId[];
export const newCitadel = (): CitadelState => ({ cycle: -1, live: null, reign: null, tributeDay: -1, history: [] });

export type ReignBuffKind = 'attack' | 'hp' | 'march' | 'gather' | 'prod' | 'build' | 'research' | 'train';
/** Citadel perks for every member of the reigning Covenant. */
export const COVENANT_PERKS: Record<'attack' | 'hp' | 'march' | 'gather', number> = { attack: 10, hp: 10, march: 10, gather: 15 };
/** The Abyssal Tithe: a server-wide production buff for every commander while a Lord Abyss reigns. */
export const REALM_PROD_PCT = 5;

export const yourCovenantReigns = (s: { citadel?: CitadelState }) => s.citadel?.reign?.covenant === 'player';
export const youAreLordAbyss = (s: { citadel?: CitadelState }) => !!s.citadel?.reign?.you && s.citadel.reign.covenant === 'player';
/** Buff % from the reign (0 while the Citadel has no ruler). */
export function reignPct(s: { citadel?: CitadelState; now?: number }, kind: ReignBuffKind): number {
  const c = s.citadel, r = c?.reign;
  if (!c || !r) return 0;
  let pct = 0;
  if (kind === 'prod') pct += REALM_PROD_PCT;
  else if (kind === 'attack' || kind === 'hp' || kind === 'march' || kind === 'gather') pct += r.covenant === 'player' ? COVENANT_PERKS[kind] : 0;
  // The decree reaches every commander in the trench, for the UTC day it was issued.
  if (c.decree && c.decree.kind === kind && c.decree.day === Math.floor((s.now ?? 0) / 86_400_000)) pct += DECREES[kind].pct;
  if (c.titles?.cycle === r.cycle) for (const id of TITLE_IDS) if (c.titles.holders[id] === 'player' && TITLES[id].kind === kind) pct += TITLES[id].pct;
  return pct;
}
/** The title you hold this reign, if any. */
export function yourTitle(s: { citadel?: CitadelState }): TitleId | null {
  const c = s.citadel; if (!c?.reign || c.titles?.cycle !== c.reign.cycle) return null;
  return TITLE_IDS.find((id) => c.titles!.holders[id] === 'player') ?? null;
}
