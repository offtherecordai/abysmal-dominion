/**
 * The shared dome registry: where every commander's dome stands on the 600 x 600 Trench Map.
 *
 * Each player has their own save, so this one small object is what makes domes real to each other:
 *  - Validation. Before a teleport command runs, the server stamps the other domes onto the player's state
 *    (`state.sector`), and the shared placement rule (core/citadel.ts `landingCheck`) refuses any spot one of
 *    them occupies. The registry is written in the same atomic, version-checked storage call as the player's
 *    save, so two commanders racing for one spot cannot both land on it: the second write fails and is retried
 *    against the fresh registry.
 *  - Broadcast. When a dome moves, every commander whose dome is in the old or the new sector gets a
 *    notification (code DOME_MOVED) with the old and new coordinates, and their next sync carries the updated
 *    sector, so the dome leaves its old spot and appears on its new one on their maps.
 *
 * One object holds the whole world, which is right for a single realm of a few thousand commanders; split it by
 * sector before going far past that.
 */
import { wearsCitadel } from '../../src/core/creator';
import { GRID, MAP_SCALE, OLD_GRID, tilePos, toCoord } from '../../src/core/mapgeo';
import type { GameState, SectorDome } from '../../src/core/state';
import { homeTile } from '../../src/core/world';
import { DEFAULT_COMMANDER, nameKey, playerTag, uniqueCallsign } from '../../src/core/profile';
import { log } from '../../src/core/state';

export const WORLD_COLLECTION = 'world';
export const DOMES_KEY = 'domes';
/** Nakama's system owner: an object no player account owns. */
export const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
/** A sector is the water within this many cells of a dome: what a commander sees of other players. */
export const SECTOR_CELLS = 60 * MAP_SCALE;
/** Notification code for "a dome moved" (positive codes are free for the game's own use). */
export const DOME_MOVED = 101;
/** The registry never grows past this many domes in one object. */
export const MAX_DOMES = 5000;

export interface Entry { X: number; Y: number; name: string; tag: string; at: number; creator?: boolean }
export interface Registry { domes: Record<string, Entry>; version: string }

/**
 * Domes written before the map grew (no `grid` stored, or 300) are read at their new coordinates: every coordinate
 * doubles, so each dome keeps its place relative to the Citadel. The next write stores them that way, with the grid.
 */
export function regridDomes(domes: Record<string, Entry>, grid: number): Record<string, Entry> {
  if (grid === GRID) return domes;
  const k = GRID / grid, out: Record<string, Entry> = {};
  for (const [id, e] of Object.entries(domes)) out[id] = { ...e, X: Math.min(GRID - 1, Math.round(e.X * k)), Y: Math.min(GRID - 1, Math.round(e.Y * k)) };
  return out;
}
export function readRegistry(nk: nkruntime.Nakama): Registry {
  const [obj] = nk.storageRead([{ collection: WORLD_COLLECTION, key: DOMES_KEY, userId: SYSTEM_USER }]);
  const raw = (obj?.value?.domes ?? {}) as Record<string, Entry>, grid = Number(obj?.value?.grid) || OLD_GRID;
  const domes = raw && typeof raw === 'object' ? regridDomes(raw, obj ? grid : GRID) : {};
  return { domes, version: obj ? obj.version : '*' };
}
export const registryWrite = (reg: Registry): nkruntime.StorageWriteRequest =>
  ({ collection: WORLD_COLLECTION, key: DOMES_KEY, userId: SYSTEM_USER, value: { domes: reg.domes, grid: GRID }, version: reg.version, permissionRead: 0, permissionWrite: 0 });

export const coordOf = (s: GameState) => { const p = tilePos(homeTile(s.world)); return toCoord(p.x, p.y); };
const cells = (a: { X: number; Y: number }, b: { X: number; Y: number }) => Math.max(Math.abs(a.X - b.X), Math.abs(a.Y - b.Y));
const near = (a: { X: number; Y: number }, b: { X: number; Y: number }) => cells(a, b) <= SECTOR_CELLS;

/** Other commanders' domes near any of the given points. */
export function sectorDomes(reg: Registry, userId: string, points: { X: number; Y: number }[]): SectorDome[] {
  const out: SectorDome[] = [];
  for (const id of Object.keys(reg.domes)) {
    if (id === userId) continue;
    const e = reg.domes[id];
    if (points.some((p) => near(p, e))) out.push({ id, name: e.name, tag: e.tag, X: e.X, Y: e.Y, ...(e.creator ? { creator: true } : {}) });
  }
  return out;
}
/**
 * Put the other commanders' domes on a player's state before their commands run: the ones near their dome and
 * near any coordinate they are trying to teleport to and, for a Random Teleport, every occupied coordinate.
 */
/** The name keys every other commander holds. The registry is the reservation list: one name, one commander. */
export function takenNames(reg: Registry, userId: string): Set<string> {
  const out = new Set<string>();
  for (const id of Object.keys(reg.domes)) if (id !== userId) out.add(nameKey(reg.domes[id].name));
  return out;
}
/**
 * No two commanders share a name. A commander still carrying the placeholder, or a name another commander holds
 * (a new arrival, or the later account of two that matched before names were unique), is given a callsign of
 * their own. They can change it in the Commander Profile. Returns true when the name changed.
 */
export function ensureUniqueName(s: GameState, reg: Registry, userId: string): boolean {
  const key = nameKey(s.commander), mine = reg.domes[userId];
  let clash = !key || key === nameKey(DEFAULT_COMMANDER);
  if (!clash) for (const id of Object.keys(reg.domes)) {
    if (id !== userId && nameKey(reg.domes[id].name) === key && (!mine || nameKey(mine.name) !== key || id < userId)) { clash = true; break; }
  }
  if (!clash) return false;
  s.commander = uniqueCallsign(userId, takenNames(reg, userId));
  log(s, `Your callsign is ${s.commander}. Change it any time in the Commander Profile.`);
  return true;
}
export function stampSector(s: GameState, reg: Registry, userId: string, now: number, want: { points?: { X: number; Y: number }[]; all?: boolean; names?: boolean } = {}) {
  s.sector = { at: now, domes: sectorDomes(reg, userId, [coordOf(s), ...(want.points ?? [])]) };
  if (want.names) s.sector.names = [...takenNames(reg, userId)];
  if (want.all) s.sector.taken = Object.keys(reg.domes).filter((id) => id !== userId).map((id) => [reg.domes[id].X, reg.domes[id].Y] as [number, number]);
}
/** After the commands ran: trim the stamp back to the player's own sector (the save keeps only that). */
export function trimSector(s: GameState, reg: Registry, userId: string, now: number) {
  s.sector = { at: now, domes: sectorDomes(reg, userId, [coordOf(s)]) };
}

export interface Move { from: { X: number; Y: number } | null; to: { X: number; Y: number }; name: string; tag: string; /** The dome stayed put: only its name or Covenant tag changed. */ renamed?: boolean }
/** Record where this player's dome stands now and under which name. Returns what the sector must hear about: a move, or a new name or tag. */
export function registerDome(reg: Registry, userId: string, s: GameState, now: number): { changed: boolean; move: Move | null } {
  const at = coordOf(s), name = `${s.commander}`.slice(0, 24), tag = playerTag(s), had = reg.domes[userId];
  // The Creator's Citadel is public (everyone sees it on the map); only the server-stamped creator can carry the mark.
  const creator = wearsCitadel(s);
  if (had && had.X === at.X && had.Y === at.Y && had.name === name && had.tag === tag && !!had.creator === creator) return { changed: false, move: null };
  if (!had && Object.keys(reg.domes).length >= MAX_DOMES) return { changed: false, move: null };
  reg.domes[userId] = { X: at.X, Y: at.Y, name, tag, at: now, ...(creator ? { creator: true } : {}) };
  const moved = !had || had.X !== at.X || had.Y !== at.Y;
  return { changed: true, move: moved ? { from: had ? { X: had.X, Y: had.Y } : null, to: at, name, tag } : { from: at, to: at, name, tag, renamed: true } };
}
/** Tell every commander in the old or the new sector that a dome left one coordinate and appeared on another. */
export function broadcastMove(nk: nkruntime.Nakama, reg: Registry, userId: string, m: Move, logger?: nkruntime.Logger): number {
  const to = Object.keys(reg.domes).filter((id) => id !== userId && (near(reg.domes[id], m.to) || (!!m.from && near(reg.domes[id], m.from))));
  if (!to.length) return 0;
  try {
    nk.notificationsSend(to.slice(0, 200).map((id) => ({ userId: id, subject: 'dome_moved', content: { id: userId, name: m.name, tag: m.tag, from: m.from, to: m.to, renamed: !!m.renamed }, code: DOME_MOVED, persistent: false })));
  } catch (e) { logger?.warn('dome broadcast failed: %v', String(e)); }
  return to.length;
}
