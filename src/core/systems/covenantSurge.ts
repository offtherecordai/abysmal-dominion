/**
 * Abyssal Pressure Storm defense: a 20-wave Covenant cooperative defense inside the Saturday storm window (Week A,
 * see core/calendar.ts). A Commander or Officer locks a start time inside the window (otherwise it starts at 20:00
 * UTC); for 40 minutes a wave of pressure-born raiders hits every member's Dome every 2 minutes. Waves 10 and 20 are
 * Elite Boss Waves: they strike the three strongest Domes and storm the Abyssal Bastion. Holding earns Personal
 * Points; a Sentinel or Rally Submarine reinforcing a teammate's Dome earns double. After two breaches the later
 * waves pass your Dome by, so a small Dome is never wiped over and over, while its submarines still reinforce others.
 * A Dome whose heat covers its demand fights warmer (+10%); a cold one fights at 85%.
 *
 * Everything is deterministic from the event (id, start, roster size) plus your own state, so the client, the game
 * server and every teammate see the same waves. Online, the server keeps one event per Covenant and carries
 * reinforcements and points between members' saves (server/src/surge.ts); offline, the simulated roster fills in.
 */
import { TROOP_CLASSES, type TroopClass } from '../../data/troops';
import type { Grant } from '../../monetization/catalog';
import { homePower, totalPower } from '../actions';
import { covMembers, inCovenant, teamCredit } from '../covenant';
import { applyGrants } from '../grants';
import { thermal } from '../economy';
import { currentOrNext, type CalSlot } from '../calendar';
import { log, type GameState } from '../state';
import { systems, type SurgeEvent, type SurgeState, type SurgeSub } from './state';

export const WAVES = 20;
export const WAVE_MS = 2 * 60_000;
/** The event window: 20 waves over 40 minutes, then 5 minutes to post results and claim. */
export const EVENT_MS = 45 * 60_000;
/** Elite Boss Waves: they carry a mutation, hit the strongest Domes and storm the Abyssal Bastion. */
export const ELITE_WAVES = [10, 20];
export const APEX_WAVES = ELITE_WAVES;
export const LEVIATHAN_WAVES = ELITE_WAVES;
/** Breaches before waves bypass a Dome ("Defenses Left"). */
export const BYPASS_AFTER = 2;
/** How many of the strongest Domes the Elite Boss Waves strike. */
export const TOP_DOMES = 3;
/** Default start inside the storm window when nobody locks one in. */
export const DEFAULT_START_MS = 20 * 3_600_000;
export const HEAT_WARM = 1.1, HEAT_COLD = 0.85;
export const MAX_DISPATCHES = 3;
/** A posted submarine guards its teammate for this many waves. */
export const POST_WAVES = 5;
/** Share of your garrison power a posted submarine carries. */
export const SUB_SHARE: Record<SurgeSub, number> = { sentinel: 0.25, rally: 0.2 };
/** Personal and Covenant point milestones. */
export const PERSONAL_TIERS = [500, 2000, 5000];
export const COVENANT_TIERS = [5000, 20000, 50000];
export const CACHE_TIERS = PERSONAL_TIERS;

function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}
const h01 = (key: string) => (hash(key) % 100000) / 100000;

export const surge = (s: GameState): SurgeState => systems(s).surge;
export const waveAt = (ev: SurgeEvent, wave: number) => ev.startAt + wave * WAVE_MS;
export const eventEnd = (ev: SurgeEvent) => ev.startAt + EVENT_MS;
export const isElite = (w: number) => ELITE_WAVES.includes(w);
export const isApex = isElite;
export const isLeviathan = isElite;
export const defensesLeft = (s: GameState) => Math.max(0, BYPASS_AFTER - surge(s).breached);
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
  const name = apex ? `Elite Boss Wave ${wave}` : `Wave ${wave}`;
  return { wave, at: waveAt(ev, wave), apex, leviathan, mutation, mult, name };
}
export const waveMerits = (wave: number) => Math.round((80 + wave * 20) * (isElite(wave) ? 2 : 1));
/** The heat check: a Dome whose heat covers its demand fights warmer. */
export const heatMult = (s: GameState) => { const t = thermal(s); return t.heat >= t.demand ? HEAT_WARM : HEAT_COLD; };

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
  return Math.max(0, ((homePower(s) - away) * pen + help) * heatMult(s));
}
export const wavePower = (s: GameState, wave: number) => Math.round(Math.max(600, surge(s).base) * waveDef(surge(s).event!, wave).mult);
/** The Abyssal Bastion holds an Elite Boss Wave when the Covenant's combined guard (by roster size) beats the roll. */
export const citadelHolds = (ev: SurgeEvent, wave: number) => h01(`${ev.id}c${wave}`) < Math.min(0.9, 0.35 + ev.size * 0.025);

// ---------------- Scheduling ----------------
export const canCommand = (s: GameState) => !!s.covenant?.founded;
/** The storm slot that holds (or will next hold) the defense. */
export const stormSlot = (t: number): CalSlot => currentOrNext(t, 'storm');
export const eventIdFor = (cov: string, sl: CalSlot) => `${cov}:storm:${sl.weekIdx}`;
/** The start times an officer can lock in: from now (or the window's opening) to the last start that still ends inside it. */
export function scheduleRange(t: number): { from: number; to: number; slot: CalSlot } {
  const slot = stormSlot(t);
  return { from: Math.max(t, slot.startAt), to: slot.endAt - EVENT_MS, slot };
}
/** Is a start time valid for the storm window that holds `t`? */
export function validStart(t: number, at: number): boolean {
  const r = scheduleRange(t);
  return Number.isFinite(at) && at >= r.from - 60_000 && at <= r.to;
}
/** Does your save hold this window's event, and has an officer locked it in? */
export const lockedIn = (s: GameState) => { const ev = surge(s).event; return !!ev && ev.id === eventIdFor(s.covenant.id ?? '', stormSlot(s.now)) && !ev.auto; };
/** Offline: the founder locks the Covenant's start time inside the storm window (once per window). */
export function scheduleStorm(s: GameState, at: number): { ok: true; startAt: number } | { ok: false; reason: string } {
  if (!inCovenant(s)) return { ok: false, reason: 'Join a Covenant first' };
  if (!canCommand(s)) return { ok: false, reason: 'Only the Commander or an officer can schedule' };
  if (!validStart(s.now, at)) return { ok: false, reason: 'Pick a time inside the storm window' };
  if (phase(s) === 'live') return { ok: false, reason: 'The storm defense is under way' };
  if (lockedIn(s)) return { ok: false, reason: 'Already scheduled for this storm' };
  const sl = stormSlot(s.now), startAt = Math.max(s.now, Math.round(at));
  const size = covMembers(s, totalPower(s)).length + 1;
  beginEvent(s, { id: eventIdFor(s.covenant.id!, sl), startAt, cov: s.covenant.id!, size, by: s.commander });
  return { ok: true, startAt };
}
/** Offline: once the storm is a day away, the Covenant's defense appears at its default time. */
export function ensureStormEvent(s: GameState) {
  if (!inCovenant(s) || s.pact) return;
  const sl = stormSlot(s.now);
  if (s.now < sl.startAt - 24 * 3_600_000) return;
  const id = eventIdFor(s.covenant.id!, sl);
  if (surge(s).event?.id === id) return;
  beginEvent(s, { id, startAt: sl.startAt + DEFAULT_START_MS, cov: s.covenant.id!, size: covMembers(s, totalPower(s)).length + 1, by: '', auto: true });
}
/** Offline: are you among the strongest Domes the Elite Boss Waves strike? */
function offlineTop(s: GameState): boolean {
  const me = totalPower(s);
  return covMembers(s, me).filter((m) => m.power > me).length < TOP_DOMES;
}
/**
 * Adopt an event (a new one resets the personal tally). The same one keeps the tally; until it starts, a locked-in
 * time replaces the default. The server calls this too, with `top` from the real roster.
 */
export function beginEvent(s: GameState, ev: SurgeEvent, top?: boolean) {
  const su = surge(s);
  if (su.event?.id === ev.id) {
    su.event.size = ev.size;
    if (s.now < su.event.startAt && (su.event.auto || !ev.auto) && (ev.startAt !== su.event.startAt || !!ev.auto !== !!su.event.auto)) {
      su.event.startAt = ev.startAt; su.event.by = ev.by; su.event.auto = !!ev.auto || undefined;
      if (!ev.auto && ev.by && ev.by !== s.commander) { const d = new Date(ev.startAt); log(s, `${ev.by} scheduled the storm defense for ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC.`); }
    }
    if (top !== undefined && su.settled < 10) su.top = top;
    return;
  }
  if (su.event && su.merits > 0) teamCredit(s, 'surge', su.merits);
  if (su.event && su.merits > 0) su.history = [{ id: su.event.id, merits: su.merits, held: su.held, at: su.event.startAt }, ...su.history].slice(0, 10);
  Object.assign(su, { event: { ...ev, auto: ev.auto || undefined }, base: Math.round(homePower(s)), settled: 0, merits: 0, streak: 0, bypass: false, held: 0, breached: 0, citadelHeld: 0, citadelFell: 0, reinforce: [], incoming: [], caches: [], covClaimed: [], covPts: 0, chest: false, log: [], top: top ?? offlineTop(s) });
}

// ---------------- Reinforcement ----------------
export const dispatchesLeft = (s: GameState) => MAX_DISPATCHES - surge(s).reinforce.length;
/** Reinforce a teammate's Dome with a Sentinel or Rally Submarine for the next five waves. Returns the posting. */
export function reinforce(s: GameState, target: string, name: string, sub: SurgeSub) {
  const su = surge(s), ph = phase(s);
  if (ph !== 'live' && ph !== 'scheduled') return { ok: false as const, reason: 'No storm defense under way' };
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
  ensureStormEvent(s);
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
      su.log.unshift({ wave, text: held ? `${w.name}: the Abyssal Bastion held` : `${w.name}: the Abyssal Bastion's outer ring fell`, good: held });
      // The boss strikes only the strongest Domes; everyone else is spared it.
      if (!su.top) continue;
    }
    if (su.bypass) { su.log.unshift({ wave, text: `${w.name} swept past your Dome`, good: true }); continue; }
    const def = domeDefense(s, wave), atk = wavePower(s, wave);
    if (def >= atk) {
      su.held++; su.streak = 0; su.merits += waveMerits(wave);
      su.log.unshift({ wave, text: `${w.name} held${w.mutation ? ` against the ${w.mutation.name}` : ''} (+${waveMerits(wave)} pts)`, good: true });
    } else {
      su.breached++; su.streak++;
      if (su.breached >= BYPASS_AFTER) su.bypass = true;
      su.log.unshift({ wave, text: su.bypass ? `${w.name} breached your Dome: later waves will pass it by` : `${w.name} breached your Dome`, good: false });
    }
  }
  su.log = su.log.slice(0, 30);
}

// ---------------- Rewards ----------------
/** Milestone rewards: Core Fuel Cells, Crystals and Hydro-Accelerators. */
const P_REWARDS: [number, number, number][] = [[1, 50, 30], [2, 150, 60], [3, 300, 180]];
const C_REWARDS: [number, number, number][] = [[1, 100, 60], [2, 250, 120], [3, 500, 240]];
export type MilestoneKind = 'p' | 'c';
export function milestoneReward(kind: MilestoneKind, tier: number): Grant[] {
  const [cells, crystals, min] = (kind === 'p' ? P_REWARDS : C_REWARDS)[tier] ?? [0, 0, 0];
  return [{ type: 'fuelCells', amount: cells }, { type: 'crystals', amount: crystals }, { type: 'acceleratorMinutes', amount: min }];
}
/** Covenant Points: online, the server's sum of every member's points; offline, the simulated roster's. */
export function covPoints(s: GameState): number {
  const su = surge(s);
  if (!su.event) return 0;
  return s.pact ? Math.max(su.covPts, su.merits) : rosterMerits(s).reduce((a, m) => a + m.merits, 0);
}
export const milestoneTiers = (kind: MilestoneKind) => (kind === 'p' ? PERSONAL_TIERS : COVENANT_TIERS);
export const milestonePts = (s: GameState, kind: MilestoneKind) => (kind === 'p' ? surge(s).merits : covPoints(s));
export const milestoneClaimed = (s: GameState, kind: MilestoneKind, tier: number) => (kind === 'p' ? surge(s).caches : surge(s).covClaimed).includes(tier);
export const milestoneReady = (s: GameState, kind: MilestoneKind, tier: number) =>
  !!surge(s).event && !milestoneClaimed(s, kind, tier) && milestonePts(s, kind) >= milestoneTiers(kind)[tier];
export function claimMilestone(s: GameState, kind: MilestoneKind, tier: number) {
  const su = surge(s);
  if (!su.event) return { ok: false as const, reason: 'No storm defense to claim from' };
  if (kind !== 'p' && kind !== 'c') return { ok: false as const, reason: 'Unknown milestone' };
  const tiers = milestoneTiers(kind);
  if (!Number.isInteger(tier) || tier < 0 || tier >= tiers.length) return { ok: false as const, reason: 'Unknown milestone' };
  if (milestoneClaimed(s, kind, tier)) return { ok: false as const, reason: 'Already claimed' };
  if (milestonePts(s, kind) < tiers[tier]) return { ok: false as const, reason: `Needs ${tiers[tier].toLocaleString('en-US')} pts` };
  const grants = milestoneReward(kind, tier);
  (kind === 'p' ? su.caches : su.covClaimed).push(tier);
  applyGrants(s, grants);
  return { ok: true as const, grants };
}
/** Every milestone that is ready, in one go. */
export function claimAll(s: GameState) {
  const grants: Grant[] = [];
  for (const kind of ['p', 'c'] as const) milestoneTiers(kind).forEach((_, i) => { if (milestoneReady(s, kind, i)) { const r = claimMilestone(s, kind, i); if (r.ok) grants.push(...r.grants); } });
  if (!grants.length) return { ok: false as const, reason: 'Nothing to claim yet' };
  const merged = new Map<string, Grant>();
  for (const g of grants) { const k = g.type; const m = merged.get(k) as { amount: number } | undefined; if (m) m.amount += (g as { amount: number }).amount; else merged.set(k, { ...g }); }
  return { ok: true as const, grants: [...merged.values()] };
}
export const claimableCount = (s: GameState) => (['p', 'c'] as const).reduce((a, k) => a + milestoneTiers(k).filter((_, i) => milestoneReady(s, k, i)).length, 0);

/** Simulated teammates' merits, for the offline standings. */
export function rosterMerits(s: GameState): { id: string; name: string; merits: number; you: boolean }[] {
  const su = surge(s), ev = su.event;
  if (!ev) return [];
  const done = su.settled / WAVES;
  const mates = covMembers(s, totalPower(s)).map((m) => ({ id: m.id, name: m.name, merits: Math.round(done * (2000 + h01(`${ev.id}${m.id}r`) * 4000)), you: false }));
  return [...mates, { id: 'you', name: s.commander, merits: su.merits, you: true }].sort((a, b) => b.merits - a.merits);
}
