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
}
export const newCitadel = (): CitadelState => ({ cycle: -1, live: null, reign: null, tributeDay: -1, history: [] });

export type ReignBuffKind = 'attack' | 'hp' | 'march' | 'gather' | 'prod';
/** Citadel perks for every member of the reigning Covenant. */
export const COVENANT_PERKS: Record<Exclude<ReignBuffKind, 'prod'>, number> = { attack: 10, hp: 10, march: 10, gather: 15 };
/** The Abyssal Tithe: a server-wide production buff for every commander while a Lord Abyss reigns. */
export const REALM_PROD_PCT = 5;

export const yourCovenantReigns = (s: { citadel?: CitadelState }) => s.citadel?.reign?.covenant === 'player';
export const youAreLordAbyss = (s: { citadel?: CitadelState }) => !!s.citadel?.reign?.you && s.citadel.reign.covenant === 'player';
/** Buff % from the reign (0 while the Citadel has no ruler). */
export function reignPct(s: { citadel?: CitadelState }, kind: ReignBuffKind): number {
  const r = s.citadel?.reign;
  if (!r) return 0;
  if (kind === 'prod') return REALM_PROD_PCT;
  return r.covenant === 'player' ? COVENANT_PERKS[kind] : 0;
}
