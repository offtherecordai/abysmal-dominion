/**
 * Read-only questions about your Covenant's territory and standing, kept free of heavy imports so the economy,
 * combat and map code can ask them without import cycles: your rank, the Accord with another Covenant, the reach
 * of the Sonar Pylon grid, and whether your Home Dome sits inside it (a Dome Cluster). Rules: core/territory.ts.
 */
import { COVENANTS } from '../data/covenant';
import { ACCORD_NAME, CLUSTER, RANK_HONOR, STRUCTURE_RADIUS, type Accord } from '../data/territory';
import { toCoord, tilePos } from './mapgeo';
import type { GameState } from './state';
import type { TerrStructure, TerritoryState } from './fresh';
import { homeTile } from './world';

/** Your Covenant's territory, or null outside a Covenant (or before the next tick has set it up). */
export function terr(s: GameState): TerritoryState | null {
  const t = s.territory, id = s.covenant?.id;
  return id && t && t.covId === id ? t : null;
}

export type CovRank = 'R5' | 'R4' | 'R3' | 'R2';
/** Founders lead (R5); in a Covenant you joined, lifetime Honor earns R3 and then an officer's R4. */
export function covRank(s: GameState): CovRank | null {
  const c = s.covenant;
  if (!c?.id) return null;
  if (c.founded) return 'R5';
  return c.honor >= RANK_HONOR.R4 ? 'R4' : c.honor >= RANK_HONOR.R3 ? 'R3' : 'R2';
}
export const isOfficer = (s: GameState) => { const r = covRank(s); return r === 'R4' || r === 'R5'; };
export const OFFICERS_ONLY = 'Only Covenant officers (R4 and R5) can do that';

// ---------------- Accords ----------------
export interface KnownCovenant { tag: string; name: string; color: string }
/** Every other Covenant on the server you could hold an Accord with: rival pacts, open Covenants and online domes' tags. */
export function knownCovenants(s: GameState): KnownCovenant[] {
  const own = ownTag(s), out = new Map<string, KnownCovenant>();
  for (const p of s.world.pacts) out.set(p.tag, { tag: p.tag, name: p.name, color: p.color });
  for (const c of COVENANTS) if (!out.has(c.tag)) out.set(c.tag, { tag: c.tag, name: c.name, color: c.color });
  for (const d of s.sector?.domes ?? []) if (d.tag && !out.has(d.tag)) out.set(d.tag, { tag: d.tag, name: `[${d.tag}]`, color: '#7c93b8' });
  out.delete(own);
  return [...out.values()];
}
export const ownTag = (s: GameState) => (s.covenant?.id ? s.covenant.tag || s.world.playerPact.tag : '');
/** Your standing with a Covenant tag: 'own' for your own Covenant, else its Accord (Neutral when none is set). */
export function standing(s: GameState, tag: string | undefined | null): Accord | 'own' {
  if (!tag) return 'neutral';
  if (s.covenant?.id && tag === ownTag(s)) return 'own';
  return terr(s)?.accords[tag] ?? 'neutral';
}
export const accordOf = (s: GameState, tag: string | undefined | null): Accord => { const v = standing(s, tag); return v === 'own' ? 'allied' : v; };
export const ALLIED_BLOCK = (tag: string) => `[${tag}] is ${ACCORD_NAME.allied}: your Accord blocks attacks on them`;
/** The tag of the Covenant that holds a world cell (rival strongholds and outposts). */
export const ownerTag = (s: GameState, owner: string) => s.world.pacts.find((p) => p.id === owner)?.tag;

// ---------------- Territory ----------------
export interface Reach { X: number; Y: number; r: number; s: TerrStructure }
/** The circles of light the Bastion and the Pylons project (the Lure projects none). */
export const reaches = (s: GameState): Reach[] => (terr(s)?.structures ?? []).filter((x) => STRUCTURE_RADIUS[x.kind] > 0).map((x) => ({ X: x.X, Y: x.Y, r: STRUCTURE_RADIUS[x.kind], s: x }));
export const bastionOf = (s: GameState) => terr(s)?.structures.find((x) => x.kind === 'bastion');
export const lureOf = (s: GameState) => terr(s)?.structures.find((x) => x.kind === 'lure');
export const inTerritory = (s: GameState, X: number, Y: number) => reaches(s).some((c) => Math.hypot(c.X - X, c.Y - Y) <= c.r);
/** Your Home Dome's map coordinate. */
export const homeCoord = (s: GameState) => { const p = tilePos(homeTile(s.world)); return toCoord(p.x, p.y); };
/** A Dome Cluster: your Home Dome stands inside your Covenant's Sonar Pylon grid. */
export const inCluster = (s: GameState) => { const h = homeCoord(s); return !!bastionOf(s) && inTerritory(s, h.X, h.Y); };
/** The Dome Cluster bonus of one kind (%), 0 outside a cluster. */
export const clusterPct = (s: GameState, k: keyof typeof CLUSTER) => (inCluster(s) ? CLUSTER[k] : 0);
