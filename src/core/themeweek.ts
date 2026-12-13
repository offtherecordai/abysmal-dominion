/**
 * Themed weeks: one skill game is featured each week (UTC, Monday to Monday) on a fixed six-week rotation, so every
 * commander on a server sees the same theme. The featured game pays 1.5× the resources and manuals from its rewarded
 * runs. Keys, Crystals and hero BioTags are never multiplied. Shared core: the client and the server compute the
 * same week from the same clock, so the boost is applied identically on both.
 */
import type { Grant } from '../monetization/catalog';

export type ThemeGame = 'nav' | 'assault' | 'reactor' | 'wreck' | 'disc' | 'ruins';
export interface Theme { id: string; game: ThemeGame; name: string; blurb: string; icon: string }
export const THEMES: readonly Theme[] = [
  { id: 'salvage', game: 'wreck', name: 'Salvage Week', blurb: 'Wreck Recovery pays 1.5× resources and manuals.', icon: '⚓' },
  { id: 'pilot', game: 'nav', name: 'Pilot Week', blurb: 'Abyssal Navigator pays 1.5× resources and manuals.', icon: '🧭' },
  { id: 'hunt', game: 'assault', name: 'Hunt Week', blurb: 'Leviathan Assault pays 1.5× resources and manuals.', icon: '🦑' },
  { id: 'discovery', game: 'disc', name: 'Discovery Week', blurb: 'Abyssal Discovery pays 1.5× for every photographed species.', icon: '📷' },
  { id: 'delve', game: 'ruins', name: 'Delve Week', blurb: 'Forgotten Civilizations pays 1.5× resources and manuals.', icon: '🏛' },
  { id: 'engineers', game: 'reactor', name: 'Engineers’ Week', blurb: 'Reactor Technician pays 1.5× resources and manuals.', icon: '⚡' },
];
export const THEME_MULT = 1.5;
const DAY = 86_400_000, WEEK = 7 * DAY, MONDAY0 = 4 * DAY;
export const themeWeekIdx = (now: number) => Math.floor((now - MONDAY0) / WEEK);
export const themeOf = (now: number): Theme => THEMES[((themeWeekIdx(now) % THEMES.length) + THEMES.length) % THEMES.length];
export const themeEndsAt = (now: number) => MONDAY0 + (themeWeekIdx(now) + 1) * WEEK;
export const isFeatured = (now: number, game: ThemeGame) => themeOf(now).game === game;

/** Multiply the resource and manual grants of a rewarded run in place (new objects: shared constants are never touched). */
export function boostGrants(now: number, game: ThemeGame, grants: Grant[], rewarded: boolean): boolean {
  if (!rewarded || !isFeatured(now, game)) return false;
  for (let i = 0; i < grants.length; i++) {
    const g = grants[i];
    if (g.type === 'resources') grants[i] = { type: 'resources', bag: Object.fromEntries(Object.entries(g.bag).map(([k, v]) => [k, Math.round((v ?? 0) * THEME_MULT)])) };
    else if (g.type === 'skillManuals' || g.type === 'combatManuals' || g.type === 'relicEssence') grants[i] = { ...g, amount: Math.round(g.amount * THEME_MULT) };
  }
  return true;
}
