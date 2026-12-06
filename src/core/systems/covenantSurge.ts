/**
 * Benthic Surge: a 20-wave Covenant cooperative defense on the Trench Map. A Commander or Officer schedules it; for
 * 40 minutes a wave of mutating deep-sea raiders erupts from the tectonic fissures every 2 minutes and hits every
 * member's Dome. Apex Mutator Waves (7, 14, 20) resist one submarine crew; Leviathan Breach Waves (10, 20) hammer the
 * Covenant Citadel instead. Holding your Dome earns Defense Merits; a Sentinel or Rally Submarine posted on a
 * teammate's Dome earns double. Two breaches in a row and the waves pass your Dome by, so a small Dome is never wiped
 * over and over, while its submarines can still reinforce stronger teammates.
 *
 * Everything is deterministic from the event (id, start, roster size) plus your own state, so the client, the game
 * server and every teammate see the same waves. Online, the server schedules events per Covenant and carries
 * reinforcements between members' saves (server/src/surge.ts); offline, the simulated roster fills in.
 */
import { HEROES } from '../../data/heroes';
import { TROOP_CLASSES, type TroopClass } from '../../data/troops';
import type { Grant } from '../../monetization/catalog';
import { homePower, totalPower } from '../actions';
import { covMembers, inCovenant } from '../covenant';
import { applyGrants } from '../grants';
import { dayIndex, type GameState } from '../state';
import { systems, type SurgeEvent, type SurgeState, type SurgeSub } from './state';

export const WAVES = 20;
export const WAVE_MS = 2 * 60_000;
/** The event window: 20 waves over 40 minutes, then 5 minutes to post results and claim. */
export const EVENT_MS = 45 * 60_000;
export const APEX_WAVES = [7, 14, 20];
export const LEVIATHAN_WAVES = [10, 20];
/** Breaches in a row before waves bypass a Dome. */
export const BYPASS_AFTER = 2;
export const MAX_DISPATCHES = 3;
/** A posted submarine guards its teammate for this many waves. */
export const POST_WAVES = 5;
/** Share of your garrison power a posted submarine carries. */
export const SUB_SHARE: Record<SurgeSub, number> = { sentinel: 0.25, rally: 0.2 };
/** Delays a Commander can schedule a Surge with (minutes). */
export const SCHEDULE_DELAYS = [0, 15, 60, 180, 720] as const;
export const CACHE_TIERS = [120, 360, 720, 1200];

function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}
const h01 = (key: string) => (hash(key) % 100000) / 100000;

export const surge = (s: GameState): SurgeState => systems(s).surge;
export const waveAt = (ev: SurgeEvent, wave: number) => ev.startAt + wave * WAVE_MS;
export const eventEnd = (ev: SurgeEvent) => ev.startAt + EVENT_MS;
export const isApex = (w: number) => APEX_WAVES.includes(w);
export const isLeviathan = (w: number) => LEVIATHAN_WAVES.includes(w);
export type SurgePhase = 'none' | 'scheduled' | 'live' | 'ended';
export function phase(s: GameState): SurgePhase {
  const ev = surge(s).event;
  if (!ev) return 'none';
  if (s.now < ev.startAt) return 'scheduled';
  if (s.now < eventEnd(ev)) return 'live';
  return 'ended';
}
/** The next wave to land (1-20), or 0 when none is left. */
export function nextWave(s: GameState): number {
  const ev = surge(s).event;
  if (!ev) return 0;
  for (let w = 1; w <= WAVES; w++) if (waveAt(ev, w) > s.now) return w;
  return 0;
}

// ---------------- The waves ----------------
export interface Mutation { name: string; resists: TroopClass; text: string }
export const MUTATIONS: Mutation[] = [
  { name: 'Carapace Bloom', resists: 'ironclad', text: 'Hardened shells shrug off Hullguard rams' },
  { name: 'Lure Swarm', resists: 'rifleman', text: 'Decoy lights scatter Spearhead harpoons' },
  { name: 'Ink Veil', resists: 'sapper', text: 'Ink clouds blind flanking Divers' },
  { name: 'Spine Tide', resists: 'rally', text: 'Spined hides blunt Goliath hammers' },
];
export interface WaveDef { wave: number; at: number; apex: boolean; leviathan: boolean; mutation: Mutation | null; /** Power relative to your starting garrison. */ mult: number; name: string }
export function waveDef(ev: SurgeEvent, wave: number): WaveDef {
  const apex = isApex(wave), leviathan = isLeviathan(wave);
  const mutation = apex || h01(`${ev.id}m${wave}`) < 0.3 ? MUTATIONS[hash(`${ev.id}k${wave}`) % MUTATIONS.length] : null;
  const mult = (0.32 + wave * 0.045) * (apex ? 1.45 : 1);
  const name = leviathan && apex ? 'Apex Leviathan Breach' : leviathan ? 'Leviathan Breach' : apex ? 'Apex Mutator Wave' : `Wave ${wave}`;
  return { wave, at: waveAt(ev, wave), apex, leviathan, mutation, mult, name };
}
export const waveMerits = (wave: number) => Math.round((8 + wave * 2) * (isApex(wave) ? 2 : 1));

/** How much of your garrison sits in each crew: a mutation blunts the crew it resists. */
function crewShare(s: GameState, cls: TroopClass): number {
  const total = TROOP_CLASSES.reduce((a, c) => a + (s.troops[c] ?? 0), 0);
  return total ? (s.troops[cls] ?? 0) / total : 0;
}
/** Your Dome's defense against one wave: home defenders (minus posted subs), teammates' posted subs, mutation penalty. */
export function domeDefense(s: GameState, wave: number): number {
  const su = surge(s), ev = su.event!;
  const away = su.reinforce.filter((r) => wave >= r.from && wave <= r.to).reduce((a, r) => a + r.power, 0);
  const help = su.incoming.filter((r) => wave >= r.first && wave <= r.last).reduce((a, r) => a + r.power, 0);
  const w = waveDef(ev, wave);
  const pen = w.mutation ? 1 - 0.3 * crewShare(s, w.mutation.resists) : 1;
  return Math.max(0, (homePower(s) - away) * pen + help);
}
export const wavePower = (s: GameState, wave: number) => Math.round(Math.max(600, surge(s).base) * waveDef(surge(s).event!, wave).mult);
/** The Citadel holds a Leviathan Breach when the Covenant's combined guard (by roster size) beats the roll. */
export const citadelHolds = (ev: SurgeEvent, wave: number) => h01(`${ev.id}c${wave}`) < Math.min(0.9, 0.35 + ev.size * 0.025);

// ---------------- Scheduling ----------------
export const canCommand = (s: GameState) => !!s.covenant?.founded;
/**
 * Offline: schedule a Surge for your Covenant (one a day). A founder schedules it; a member's request is answered
 * by an officer, who sets it 15 minutes out. Online, the server schedules (ad_surge_start) and this is refused.
 */
export function scheduleSurge(s: GameState, delayMin: number): { ok: true; startAt: number } | { ok: false; reason: string } {
  if (!inCovenant(s)) return { ok: false, reason: 'Join a Covenant first' };
  if (!(SCHEDULE_DELAYS as readonly number[]).includes(delayMin)) return { ok: false, reason: 'Pick a start time' };
  const su = surge(s), ph = phase(s);
  if (ph === 'scheduled' || ph === 'live') return { ok: false, reason: 'A Surge is already on the way' };
  if (su.lastDay === dayIndex(s.now)) return { ok: false, reason: 'One Surge a day: your Covenant has had today’s' };
  const delay = canCommand(s) ? delayMin : Math.max(15, delayMin);
  const startAt = s.now + delay * 60_000;
  const size = covMembers(s, totalPower(s)).length + 1;
  beginEvent(s, { id: `${s.covenant.id!}:${dayIndex(s.now)}:${hash(`${s.rngSeed}:${s.now}`) % 10000}`, startAt, cov: s.covenant.id!, size, by: canCommand(s) ? s.commander : 'Officer' });
  su.lastDay = dayIndex(s.now);
  return { ok: true, startAt };
}
/** Adopt an event (a new one resets the personal tally; the same one is a no-op). The server calls this too. */
export function beginEvent(s: GameState, ev: SurgeEvent) {
  const su = surge(s);
  if (su.event?.id === ev.id) { su.event.size = ev.size; return; }
  if (su.event && su.merits > 0) su.history = [{ id: su.event.id, merits: su.merits, held: su.held, at: su.event.startAt }, ...su.history].slice(0, 10);
  Object.assign(su, { event: { ...ev }, base: Math.round(homePower(s)), settled: 0, merits: 0, streak: 0, bypass: false, held: 0, breached: 0, citadelHeld: 0, citadelFell: 0, reinforce: [], incoming: [], caches: [], chest: false, log: [] });
  if (ev.startAt <= s.now) su.base = Math.round(homePower(s));
}

// ---------------- Reinforcement ----------------
export const dispatchesLeft = (s: GameState) => MAX_DISPATCHES - surge(s).reinforce.length;
/** Post a Sentinel or Rally Submarine on a teammate's Dome for the next five waves. Returns the posting. */
export function reinforce(s: GameState, target: string, name: string, sub: SurgeSub) {
  const su = surge(s), ph = phase(s);
  if (ph !== 'live' && ph !== 'scheduled') return { ok: false as const, reason: 'No Surge under way' };
  if (sub !== 'sentinel' && sub !== 'rally') return { ok: false as const, reason: 'Send a Sentinel or a Rally Submarine' };
  if (dispatchesLeft(s) <= 0) return { ok: false as const, reason: 'All your submarines are posted' };
  const first = Math.max(1, nextWave(s) || (ph === 'scheduled' ? 1 : 0));
  if (!first) return { ok: false as const, reason: 'The last wave has landed' };
  if (su.reinforce.some((r) => r.target === target && r.to >= first)) return { ok: false as const, reason: 'You already guard that Dome' };
  const power = Math.round(homePower(s) * SUB_SHARE[sub]);
  if (power <= 0) return { ok: false as const, reason: 'Train some crews first' };
  const post = { target, name: name.slice(0, 24), sub, power, from: first, to: Math.min(WAVES, first + POST_WAVES - 1) };
  su.reinforce.push(post);
  return { ok: true as const, post };
}
/** The receiving end (server: the teammate's save). */
export function receive(s: GameState, ev: SurgeEvent, from: string, name: string, sub: SurgeSub, power: number, first: number, last: number) {
  const su = surge(s);
  if (su.event?.id !== ev.id) beginEvent(s, ev);
  su.incoming.push({ from, name: name.slice(0, 24), sub, power, first, last });
  if (su.incoming.length > 12) su.incoming.shift();
}
/** Offline: the simulated teammates post submarines on your Dome during the hardest stretches. */
function simulatedHelp(s: GameState) {
  const su = surge(s), ev = su.event!;
  if (su.incoming.length || s.pact) return;
  const mates = covMembers(s, totalPower(s)).filter((m) => m.online || h01(`${ev.id}${m.id}`) < 0.5).slice(0, 3);
  mates.forEach((m, i) => {
    const first = [6, 13, 17][i] ?? 6, sub: SurgeSub = i % 2 ? 'rally' : 'sentinel';
    su.incoming.push({ from: m.id, name: m.name, sub, power: Math.round(Math.min(m.power, su.base * 1.5) * SUB_SHARE[sub]), first, last: Math.min(WAVES, first + POST_WAVES - 1) });
  });
}

// ---------------- Settlement ----------------
/** Resolve every wave that has landed. Runs on each tick (client and server alike). */
export function settleSurge(s: GameState) {
  const su = surge(s), ev = su.event;
  if (!ev || su.settled >= WAVES || s.now < waveAt(ev, su.settled + 1)) return;
  if (!su.base) su.base = Math.round(homePower(s));
  simulatedHelp(s);
  while (su.settled < WAVES && waveAt(ev, su.settled + 1) <= s.now) {
    const wave = ++su.settled, w = waveDef(ev, wave);
    // Posted submarines earn double merits whatever the wave does to your own Dome.
    const posts = su.reinforce.filter((r) => wave >= r.from && wave <= r.to);
    if (posts.length) su.merits += waveMerits(wave) * 2 * posts.length;
    if (w.leviathan) {
      const held = citadelHolds(ev, wave);
      if (held) { su.citadelHeld++; su.merits += waveMerits(wave); } else su.citadelFell++;
      su.log.unshift({ wave, text: held ? `${w.name}: the Covenant Citadel held` : `${w.name}: the Citadel's outer ring fell`, good: held });
      if (wave !== WAVES) continue;
    }
    if (su.bypass) { su.log.unshift({ wave, text: `${w.name} swept past your Dome`, good: true }); continue; }
    const def = domeDefense(s, wave), atk = wavePower(s, wave);
    if (def >= atk) {
      su.held++; su.streak = 0; su.merits += waveMerits(wave);
      su.log.unshift({ wave, text: `${w.name} held${w.mutation ? ` against the ${w.mutation.name}` : ''} (+${waveMerits(wave)} Merits)`, good: true });
    } else {
      su.breached++; su.streak++;
      if (su.streak >= BYPASS_AFTER) su.bypass = true;
      su.log.unshift({ wave, text: su.bypass ? `${w.name} breached your Dome: later waves will pass it by` : `${w.name} breached your Dome`, good: false });
    }
  }
  su.log = su.log.slice(0, 30);
}

// ---------------- Rewards ----------------
const mythics = HEROES.filter((h) => h.rarity === 'mythic');
const mythicOf = (key: string) => mythics[hash(key) % mythics.length]?.id ?? 'universal';
export function cacheReward(s: GameState, tier: number): Grant[] {
  const ev = surge(s).event;
  const g: Grant[] = [
    { type: 'material', id: 'rigPlating', amount: [20, 40, 70, 110][tier] },
    { type: 'material', id: 'probeCatalysts', amount: [5, 10, 18, 30][tier] },
    { type: 'material', id: 'helixSamples', amount: [2, 4, 7, 12][tier] },
  ];
  if (tier >= 2) g.push({ type: 'bioSignatures', heroId: mythicOf(`${ev?.id}:${tier}`), amount: tier === 3 ? 3 : 2 });
  return g;
}
/** Claim a Personal Containment Cache once your merits reach its tier. */
export function claimCache(s: GameState, tier: number) {
  const su = surge(s);
  if (!su.event) return { ok: false as const, reason: 'No Surge to claim from' };
  if (!Number.isInteger(tier) || tier < 0 || tier >= CACHE_TIERS.length) return { ok: false as const, reason: 'Unknown cache' };
  if (su.caches.includes(tier)) return { ok: false as const, reason: 'Already claimed' };
  if (su.merits < CACHE_TIERS[tier]) return { ok: false as const, reason: `Needs ${CACHE_TIERS[tier]} Defense Merits` };
  const grants = cacheReward(s, tier);
  su.caches.push(tier);
  applyGrants(s, grants);
  return { ok: true as const, grants };
}
/** The Covenant Sector Chest: its tier comes from the Citadel's stands, the same for every member. */
export function chestTier(s: GameState): number {
  const su = surge(s);
  return 1 + su.citadelHeld + (su.held >= 12 ? 1 : 0);
}
export function chestReward(s: GameState): Grant[] {
  const t = chestTier(s), ev = surge(s).event;
  return [
    { type: 'material', id: 'rigPlating', amount: 30 * t },
    { type: 'material', id: 'probeCatalysts', amount: 8 * t },
    { type: 'material', id: 'helixSamples', amount: 3 * t },
    { type: 'bioSignatures', heroId: mythicOf(`${ev?.id}:chest`), amount: Math.min(3, t) },
  ];
}
export function claimChest(s: GameState) {
  const su = surge(s);
  if (!su.event || phase(s) !== 'ended' || su.settled < WAVES) return { ok: false as const, reason: 'The chest opens when the last wave has landed' };
  if (su.chest) return { ok: false as const, reason: 'Already opened' };
  const grants = chestReward(s);
  su.chest = true;
  applyGrants(s, grants);
  return { ok: true as const, grants };
}

/** Simulated teammates' merits, for the offline standings. */
export function rosterMerits(s: GameState): { id: string; name: string; merits: number; you: boolean }[] {
  const su = surge(s), ev = su.event;
  if (!ev) return [];
  const done = su.settled / WAVES;
  const mates = covMembers(s, totalPower(s)).map((m) => ({ id: m.id, name: m.name, merits: Math.round(done * (200 + h01(`${ev.id}${m.id}r`) * 900)), you: false }));
  return [...mates, { id: 'you', name: s.commander, merits: su.merits, you: true }].sort((a, b) => b.merits - a.merits);
}
