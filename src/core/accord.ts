/**
 * Read-only questions about your Covenant's territory and standing, kept free of heavy imports so the economy,
 * combat and map code can ask them without import cycles: your rank, the Accord with another Covenant, the reach
 * of the Sonar Pylon grid, and whether your Home Dome sits inside it (a Dome Cluster). Rules: core/territory.ts.
 */
import { COVENANTS } from '../data/covenant';
import { ACCORD_NAME, CLUSTER, TIER_HONOR, STRUCTURE_RADIUS, type Accord } from '../data/territory';
import { OFFICER_TIER, WARLORD, titleOf, type TierLevel } from './covorder';
import { toCoord, tilePos } from './mapgeo';
import type { GameState } from './state';
import type { TerrStructure, TerritoryState } from './fresh';
import { homeTile } from './world';
import { permTier, type PermId } from './covorder';

/** Your Covenant's territory, or null outside a Covenant (or before the next tick has set it up). Offline play only. */
/** Whose territory this save follows: a server Covenant (`pact:<group id>`) or the offline Covenant. */
export const terrKey = (s: GameState): string | null => (s.pact?.id ? `pact:${s.pact.id}` : s.covenant?.id ?? null);
export function terr(s: GameState): TerritoryState | null {
  const t = s.territory, id = terrKey(s);
  return id && t && t.covId === id ? t : null;
}

/**
 * Your tier in the offline Covenant: founders are its Warlord; in one you joined, lifetime Honor lifts you a tier at
 * a time up to Admiral, unless the Warlord has placed you higher. Shown by its title, never by number.
 */
export function covTier(s: GameState): TierLevel | null {
  // A server Covenant: the game server mirrors this member's tier onto the save (server/src/social.ts).
  if (s.pact?.id) return (s.covTierReal ?? 1) as TierLevel;
  const c = s.covenant;
  if (!c?.id) return null;
  if (c.founded) return WARLORD;
  const set = c.order?.tiers.you;
  const earned: TierLevel = c.honor >= TIER_HONOR[4] ? 4 : c.honor >= TIER_HONOR[3] ? 3 : c.honor >= TIER_HONOR[2] ? 2 : 1;
  return set && set > earned ? set : earned;
}
export const covTitle = (s: GameState) => { const t = covTier(s); return t ? titleOf(s.covenant.order, t) : ''; };
export const isOfficer = (s: GameState) => (covTier(s) ?? 0) >= OFFICER_TIER;
/** May this commander take a leadership action? The Warlord chooses the lowest tier for each (officers by default). */
export const canDo = (s: GameState, id: PermId) => (covTier(s) ?? 0) >= permTier(s.pact?.id ? s.covOrder : s.covenant?.order, id);
export const permDenied = (s: GameState, id: PermId) => { const t = permTier(s.pact?.id ? s.covOrder : s.covenant?.order, id); return t === OFFICER_TIER ? officersOnly(s) : t >= 5 ? `Only the ${titleOf(s.covenant?.order, WARLORD)} can do that` : `Only tier ${t} and up can do that (set by the Warlord)`; };
export const officersOnly = (s: GameState) => `Only the ${titleOf(s.covenant?.order, OFFICER_TIER, true)} and the ${titleOf(s.covenant?.order, WARLORD)} can do that`;

// ---------------- Accords ----------------
export interface KnownCovenant { tag: string; name: string; color: string }
/** Every other Covenant on the server you could hold an Accord with: rival pacts, open Covenants and online domes' tags. */
export function knownCovenants(s: GameState): KnownCovenant[] {
  const own = ownTag(s), out = new Map<string, KnownCovenant>();
  for (const p of s.world.pacts) out.set(p.tag, { tag: p.tag, name: p.name, color: p.color });
  for (const c of COVENANTS) if (!out.has(c.tag)) out.set(c.tag, { tag: c.tag, name: c.name, color: c.color });
  if (s.pact?.id) {
    // A real Covenant holds Accords with real ones only: those it has set, and the tags of domes in its sector.
    out.clear();
    for (const t of Object.keys(s.covOrder?.accords ?? {})) out.set(t, { tag: t, name: `[${t}]`, color: '#7c93b8' });
  }
  for (const d of s.sector?.domes ?? []) if (d.tag && !out.has(d.tag)) out.set(d.tag, { tag: d.tag, name: `[${d.tag}]`, color: '#7c93b8' });
  out.delete(own);
  return [...out.values()];
}
export const ownTag = (s: GameState) => (s.pact?.id ? s.pact.tag : s.covenant?.id ? s.covenant.tag || s.world.playerPact.tag : '');
/** Your standing with a Covenant tag: 'own' for your own Covenant, else its Accord (Neutral when none is set). */
export function standing(s: GameState, tag: string | undefined | null): Accord | 'own' {
  if (!tag) return 'neutral';
  // A real Covenant: Accords set by its Warlord on the server, mirrored onto every member's save.
  if (s.pact?.id) return tag === s.pact.tag ? 'own' : s.covOrder?.accords?.[tag] ?? 'neutral';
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
/** The lit grid: every structure with a reach, except a Pylon a rival has burned (core/beacons.ts). */
export const reaches = (s: GameState): Reach[] => { const t = terr(s), sc = t?.scorched; return (t?.structures ?? []).filter((x) => STRUCTURE_RADIUS[x.kind] > 0 && !(sc && s.now < (sc[x.id] ?? 0))).map((x) => ({ X: x.X, Y: x.Y, r: STRUCTURE_RADIUS[x.kind], s: x })); };
export const bastionOf = (s: GameState) => terr(s)?.structures.find((x) => x.kind === 'bastion');
export const lureOf = (s: GameState) => terr(s)?.structures.find((x) => x.kind === 'lure');
/** Where the Kraken surfaces: at the Leviathan Lure, or at the Bastion for a Covenant without one. */
export const huntSite = (s: GameState) => lureOf(s) ?? bastionOf(s);
export const inTerritory = (s: GameState, X: number, Y: number) => reaches(s).some((c) => Math.hypot(c.X - X, c.Y - Y) <= c.r);
/** Your Home Dome's map coordinate. */
export const homeCoord = (s: GameState) => { const p = tilePos(homeTile(s.world)); return toCoord(p.x, p.y); };
/** A Dome Cluster: your Home Dome stands inside your Covenant's Sonar Pylon grid. */
export const inCluster = (s: GameState) => { const h = homeCoord(s); return !!bastionOf(s) && inTerritory(s, h.X, h.Y); };
/** The Dome Cluster bonus of one kind (%), 0 outside a cluster. */
export const clusterPct = (s: GameState, k: keyof typeof CLUSTER) => (inCluster(s) ? CLUSTER[k] : 0);
