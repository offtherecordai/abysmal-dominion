/**
 * Perimeter Sonar: every hostile lock on something of yours, gathered into one list for the screen-edge warning and
 * the SONAR PERIMETER ALERT bar (ui/sonar.ts). Three kinds of target:
 *
 *  - Home Dome: a commander's raid (or a Covenant Rally) marching on your dome, simulated or a real player's.
 *  - Strata Pocket: a rival captain due to reach a pocket your squad holds (or is sailing to hold).
 *  - Freighter: a sector raider band closing on a Sunken Freighter you have at sea.
 *
 * It also answers a lock: Call Covenant Garrison sends your Covenant an urgent ping, and a fellow member's garrison
 * march reaches the Home Dome a little later and stiffens its defense while the threat stands.
 * Pure reads of the save except `callGarrison`, so the browser and the game server agree.
 */
import { GRID, MAP_SCALE, hash01, nodePos, toCoord, tilePos } from './mapgeo';
import { challengersDuring, nodeById, NODE_NAME } from './gather';
import { raiderBand, RAID_CAP, successfulRaids } from './ops/freighterEscort';
import { ops } from './ops/state';
import { log, type GameState } from './state';
import { homeTile } from './world';
import { landingCheck } from './citadel';
import type { Squad } from '../data/troops';

export type ThreatTarget = 'dome' | 'pocket' | 'freighter';
export const TARGET_NAME: Record<ThreatTarget, string> = { dome: 'Home Dome', pocket: 'Strata Pocket', freighter: 'Freighter' };
export interface Threat {
  id: string;
  /** A lone hostile march, or a Covenant Rally (heavier). */ kind: 'march' | 'rally';
  target: ThreatTarget;
  /** The attacker's Covenant tag (may be empty) and captain name. */ tag: string; name: string;
  arriveAt: number;
  /** What is being struck, e.g. "Isotope Strata Pocket". */ label: string;
  /** Map coordinate of the target, when it is on the Trench Map (freighters sail the shipping lanes, off the map). */ at: { X: number; Y: number } | null;
  /** The pocket's id, or the freighter's. */ ref?: string;
  /**
   * The attacker's Home Dome on the Trench Map, where the red march trajectory starts. `dome` is the map key of a
   * real commander's dome already drawn there (`rd:<id>`); without one the map draws the attacker's dome itself.
   */
  from?: { X: number; Y: number }; dome?: string;
  /** When the fleet set sail (else it is counted back from the warning lead), its subs by class, or just their count. */
  departAt?: number; fleet?: Squad; troops?: number;
  /** The attacker's power, when known. */ power?: number;
}

/** Strata Pocket and freighter locks show this far ahead (Home Dome raids carry their own 15-minute warning). */
export const POCKET_WARN_MS = 10 * 60_000;
export const FREIGHTER_WARN_MS = 5 * 60_000;
/** Under this, the edge pulse quickens. */
export const URGENT_MS = 30_000;

/** A raid is a Covenant Rally when its seed says so (a fixed property of that raid, so it never flickers). */
export const isRallyRaid = (attacker: string, arriveAt: number) => hash01(`rally:${attacker}:${Math.floor(arriveAt / 1000)}`) < 0.3;
/** A Covenant Rally brings this much more fleet than a lone march. */
export const RALLY_MULT = 1.3;

const coordOf = (p: { x: number; y: number }) => toCoord(p.x, p.y);

/** Every hostile lock on your Home Dome, your held Strata Pockets and your freighters at sea, soonest first. */
export function threats(s: GameState): Threat[] {
  const out: Threat[] = [];
  const home = coordOf(tilePos(homeTile(s.world)));
  const inc = s.pvp.incoming;
  if (inc && inc.arriveAt > s.now) {
    out.push({ id: `dome:${inc.attacker}:${inc.arriveAt}`, kind: inc.rally ? 'rally' : 'march', target: 'dome', tag: inc.pact, name: inc.attacker, arriveAt: inc.arriveAt, label: TARGET_NAME.dome, at: home, fleet: inc.squad, power: inc.power });
  }
  for (const r of s.pvp.realIncoming ?? []) {
    if (r.arriveAt <= s.now) continue;
    // A real commander's raid starts from their dome: the one the server put on your map, or where it stood at launch.
    const sd = s.sector?.domes?.find((d) => d.id === r.attackerId);
    out.push({ id: `dome:${r.raidId}`, kind: 'march', target: 'dome', tag: r.attackerTag ?? '', name: r.attackerName, arriveAt: r.arriveAt, label: TARGET_NAME.dome, at: home,
      from: sd ? { X: sd.X, Y: sd.Y } : r.from, dome: sd ? `rd:${sd.id}` : undefined, departAt: r.departAt, fleet: r.squad, troops: r.troops });
  }
  // Pockets: rival captains due while your squad is anchored there (or will be by the time they come).
  const seen = new Set<string>();
  for (const m of s.marches) {
    const id = m.gather?.nodeId;
    // A squad that has arrived is marked resolved but still holds the pocket until it sails: warn for it too (core/tick.ts).
    if (!id || m.returnAt <= s.now || seen.has(id)) continue;
    const n = nodeById(s, id);
    if (!n) continue;
    seen.add(id);
    for (const o of challengersDuring(s, n, m, s.now, s.now + POCKET_WARN_MS)) {
      if (o.from <= s.now) continue;
      const at = nodePos(s.world, n);
      out.push({ id: `pocket:${n.id}:${o.slot}`, kind: 'march', target: 'pocket', tag: o.tag, name: o.name, arriveAt: o.from, label: `Lv ${n.level} ${NODE_NAME[n.kind]}`, at: at ? coordOf(at) : null, ref: n.id });
    }
  }
  const f = ops(s).freighter;
  for (const x of f?.fleet ?? []) {
    if (x.delivered || x.ambushDone || !x.ambushAt || x.ambushAt <= s.now || x.ambushAt - s.now > FREIGHTER_WARN_MS || successfulRaids(x) >= RAID_CAP) continue;
    const band = raiderBand(`raider:${x.id}:${f.seed}`);
    out.push({ id: `freighter:${x.id}`, kind: 'march', target: 'freighter', tag: band.tag, name: band.name, arriveAt: x.ambushAt, label: 'Sunken Freighter', at: null, ref: x.id });
  }
  for (const t of out) if (t.at && !t.from) t.from = rivalHome(s, t);
  return out.sort((a, b) => a.arriveAt - b.arriveAt);
}

/**
 * Where a simulated attacker's Home Dome stands: 52 to 80 coordinates off the target in a direction seeded from the
 * threat, nudged onto open seabed a dome could land on (never on a pocket, a monster, the Citadel or another dome).
 * Worked out once per threat and kept, so the dome never hops while its fleet is out.
 */
const homes = new Map<string, { X: number; Y: number }>();
function rivalHome(s: GameState, t: Threat): { X: number; Y: number } {
  const key = `${s.rngSeed}:${t.id}`, known = homes.get(key);
  if (known) return known;
  const at = t.at!, a0 = hash01(`path:${t.id}`) * Math.PI * 2, d0 = (26 + hash01(`dist:${t.id}`) * 14) * MAP_SCALE;
  const clamp = (v: number) => Math.max(0, Math.min(GRID_MAX, Math.round(v)));
  const spot = (a: number, d: number) => ({ X: clamp(at.X + Math.cos(a) * d), Y: clamp(at.Y + Math.sin(a) * d) });
  let best = spot(a0, d0);
  search: for (let dd = 0; dd <= 24 * MAP_SCALE; dd += 4 * MAP_SCALE) for (let k = 0; k < 12; k++) {
    // Fan out from the seeded heading: a little either side first, then further round.
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.32, c = spot(a, d0 + dd);
    if (Math.hypot(c.X - at.X, c.Y - at.Y) < 20 * MAP_SCALE) continue;
    if (landingCheck(s, c.X, c.Y).ok) { best = c; break search; }
  }
  if (homes.size > 64) homes.delete(homes.keys().next().value!);
  homes.set(key, best);
  return best;
}

// ---------------- Call Covenant Garrison ----------------
export interface GarrisonMarch {
  /** The threat it answers. */ for: string;
  name: string;
  /** Only a Home Dome lock draws a garrison march; a pocket or freighter ping goes out to the Covenant alone. */ dome: boolean;
  /** The member answers the ping at `sentAt`; the march reaches your Home Dome at `arriveAt` and stands until `until`. */
  sentAt: number; arriveAt: number; until: number;
}
export interface SonarState { garrison: GarrisonMarch[] }
export const newSonar = (): SonarState => ({ garrison: [] });
/** Defense a fellow member's garrison adds to the Home Dome while it stands. */
export const GARRISON_DEF_PCT = 15;
const GARRISON_NAMES = ['Orla Fathom', 'Bren Tidewell', 'Ysa Coldmere', 'Tamsin Reef', 'Hollis Brine', 'Cato Vane', 'Mira Deepset', 'Juno Kelvar'];

const sonar = (s: GameState): SonarState => (s.sonar ??= newSonar());
export const garrisonFor = (s: GameState, threatId: string) => sonar(s).garrison.find((g) => g.for === threatId);
/** A fellow member's garrison standing on your Home Dome right now. */
export const garrisonPct = (s: GameState) => (sonar(s).garrison.some((g) => g.dome && g.arriveAt <= s.now && s.now < g.until) ? GARRISON_DEF_PCT : 0);
/** Garrison marches already answered (sent) by now, for the teal shimmer. */
export const garrisonsSent = (s: GameState) => sonar(s).garrison.filter((g) => g.dome && g.sentAt <= s.now && s.now < g.until);

/**
 * Ping your Covenant for reinforcements against one lock. Against a Home Dome lock a member answers within seconds and
 * sails a garrison march to the dome (+15% defense while it stands); a pocket or freighter ping only goes to the Covenant.
 */
export function callGarrison(s: GameState, threatId: string): { ok: true; name: string } | { ok: false; reason: string } {
  if (!s.covenant?.id) return { ok: false, reason: 'Join a Covenant to request Tether Support' };
  const t = threats(s).find((x) => x.id === threatId);
  if (!t) return { ok: false, reason: 'That contact is gone from the sonar' };
  if (garrisonFor(s, threatId)) return { ok: false, reason: 'Your Covenant already answered that ping' };
  const h = (k: string) => hash01(`tether:${threatId}:${k}`);
  const name = GARRISON_NAMES[Math.floor(h('n') * GARRISON_NAMES.length)];
  const sentAt = s.now + 4000 + Math.floor(h('s') * 8000);
  // The march sails a minute or so, but never later than the threat when there is still time to beat it.
  const sail = 30_000 + Math.floor(h('t') * 60_000), room = t.arriveAt - sentAt - 5000;
  const arriveAt = sentAt + Math.max(5000, Math.min(sail, room > 5000 ? room : sail));
  const g = sonar(s).garrison.filter((x) => x.until > s.now);
  g.push({ for: threatId, name, dome: t.target === 'dome', sentAt, arriveAt, until: Math.max(arriveAt, t.arriveAt) + 60_000 });
  sonar(s).garrison = g.slice(-8);
  log(s, `📡 Sonar ping: Tether Support requested from your Covenant for your ${t.target === 'dome' ? 'Home Dome' : t.label} against [${t.tag}] ${t.name}.`);
  return { ok: true, name: t.target === 'dome' ? name : '' };
}

/**
 * Where a Tether Support march is on the Trench Map: it sails in from a fellow member's side of the sector and then
 * holds station just beside your Home Dome until it stands down.
 */
export function tetherPath(s: GameState, g: GarrisonMarch, now: number): { from: { X: number; Y: number }; to: { X: number; Y: number }; pos: { X: number; Y: number }; k: number } | null {
  if (!g.dome || now < g.sentAt || now >= g.until) return null;
  const home = coordOf(tilePos(homeTile(s.world)));
  const clamp = (v: number) => Math.max(0, Math.min(GRID_MAX, Math.round(v)));
  const a = hash01(`ally:${g.for}`) * Math.PI * 2, d = (22 + hash01(`allyd:${g.for}`) * 10) * MAP_SCALE;
  const from = { X: clamp(home.X + Math.cos(a) * d), Y: clamp(home.Y + Math.sin(a) * d) };
  // Hold station two units off the dome on the side it came from, so it never sits on the dome plate.
  const to = { X: home.X + Math.cos(a) * 2, Y: home.Y + Math.sin(a) * 2 };
  const k = Math.max(0, Math.min(1, (now - g.sentAt) / Math.max(1, g.arriveAt - g.sentAt)));
  return { from, to, pos: { X: from.X + (to.X - from.X) * k, Y: from.Y + (to.Y - from.Y) * k }, k };
}

// ---------------- The hostile march on the Trench Map ----------------
/** How long before arrival each kind of lock set sail (Home Dome raids are warned 15 minutes out). */
const LEAD_MS: Record<ThreatTarget, number> = { dome: 15 * 60_000, pocket: POCKET_WARN_MS, freighter: FREIGHTER_WARN_MS };
const GRID_MAX = GRID - 1;
/** Where the hostile fleet sailed from and where it is now (map coordinates), for the red march trajectory. */
export function threatPath(t: Threat, now: number): { from: { X: number; Y: number }; to: { X: number; Y: number }; pos: { X: number; Y: number }; k: number } | null {
  if (!t.at) return null;
  // From the attacker's dome (threats() always sets one for a target on the map).
  const from = t.from ?? t.at;
  const lead = t.departAt != null && t.arriveAt > t.departAt ? t.arriveAt - t.departAt : LEAD_MS[t.target];
  const k = Math.max(0, Math.min(1, 1 - (t.arriveAt - now) / lead));
  return { from, to: t.at, pos: { X: from.X + (t.at.X - from.X) * k, Y: from.Y + (t.at.Y - from.Y) * k }, k };
}
