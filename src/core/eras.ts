/**
 * TRENCH ERAS — the long-term schedule, by the Trench's age (core/stateage.ts stateDay). Content arrives gradually as
 * a Trench matures instead of all at once: each era raises how far the pilot games go (their higher tiers open),
 * and future eras are where new regions, civilisations and championships land.
 *
 *   Days 1–7 The Awakening · 8–30 Expansion · 31–60 The Ancient Discovery · 61–90 The Hadal Age ·
 *   91–180 The Lost Empire · 181–365 Dominion Ascension · then later seasons.
 *
 * Server-driven: the start days come from the live-ops config (`eras.startDays`), so a schedule can move without a
 * code change; the defaults below follow the directive. The caps are enforced by the game rules (start commands).
 */
import { stateDay } from './stateage';

export type EraId = 'awakening' | 'expansion' | 'ancient' | 'hadal' | 'lostempire' | 'ascension';
export const ERAS: { id: EraId; name: string; from: number; blurb: string }[] = [
  { id: 'awakening', name: 'The Awakening', from: 1, blurb: 'The first domes light up. Learn the deep.' },
  { id: 'expansion', name: 'Expansion', from: 8, blurb: 'Deeper dives, harder beasts, wider salvage fields.' },
  { id: 'ancient', name: 'The Ancient Discovery', from: 31, blurb: 'The temples open fully; the Hadal Trench can be photographed.' },
  { id: 'hadal', name: 'The Hadal Age', from: 61, blurb: 'The deepest encounters and Covenant wars.' },
  { id: 'lostempire', name: 'The Lost Empire', from: 91, blurb: 'A drowned civilisation and its technology.' },
  { id: 'ascension', name: 'Dominion Ascension', from: 181, blurb: 'The road to the Supreme Dominion.' },
];
let starts = ERAS.map((e) => e.from);
/** From the live-ops config (called once at load on the server, and on the client). */
export function setEraStarts(days?: number[] | null) {
  if (!Array.isArray(days) || days.length !== ERAS.length || !days.every((d, i) => Number.isInteger(d) && d >= 1 && (i === 0 || d > days[i - 1]))) { starts = ERAS.map((e) => e.from); return; }
  starts = days.slice();
}
export const eraStart = (i: number) => starts[i];
export function eraIndex(now: number): number { const d = stateDay(now); let i = 0; for (let k = 0; k < starts.length; k++) if (d >= starts[k]) i = k; return i; }
export const eraOf = (now: number) => ERAS[eraIndex(now)];

/** How far each pilot game reaches in each era (index = era). */
export type EraGame = 'nav' | 'assault' | 'wreck' | 'ruins' | 'reactor' | 'disc';
export const ERA_CAPS: Record<EraGame, number[]> = {
  nav: [4, 7, 10, 10, 10, 10],
  assault: [4, 8, 12, 12, 12, 12],
  wreck: [5, 10, 15, 15, 15, 15],
  ruins: [4, 8, 12, 12, 12, 12],
  reactor: [10, 20, 30, 30, 30, 30],
  disc: [2, 3, 4, 4, 4, 4], // Discovery zones
};
export const eraCap = (g: EraGame, now: number) => ERA_CAPS[g][eraIndex(now)];
/** The era a tier opens in (null when it is open now). */
export function eraLock(g: EraGame, tier: number, now: number): { era: string; day: number } | null {
  if (tier <= eraCap(g, now)) return null;
  const i = ERA_CAPS[g].findIndex((c) => c >= tier);
  return i < 0 ? { era: 'a later season', day: 0 } : { era: ERAS[i].name, day: starts[i] };
}
export const eraLockText = (l: { era: string; day: number }) => (l.day ? `Opens in ${l.era} (Trench day ${l.day})` : `Opens in ${l.era}`);
