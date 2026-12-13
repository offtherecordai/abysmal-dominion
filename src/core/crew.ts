/**
 * THE LIVING DOMINION — the Dome's crew. Workers arrive as the Dome grows (housing and morale permitting) and as
 * castaways are rescued; any worker can be trained into a specialist (engineer, scientist, diver, medic, security,
 * sub crew) whose responsibility gives a real bonus, up to the cap its building sets. The crew eats rations every
 * hour; morale (food, medics, life support, recent crises handled) scales every bonus.
 *
 * Settlement events — a hull breach, an equipment failure, a distress beacon, a damaged scout sub, reactor
 * instability, a pressure-sickness outbreak — turn up every few hours (at most three waiting). They never expire
 * and never hurt: they are jobs to dispatch crew to (who are away from their posts meanwhile), and they pay. Reactor
 * instability is fixed by hand: a small Reactor Technician grid, replayed on the server.
 */
import type { Grant } from '../monetization/catalog';
import { applyGrants } from './grants';
import { canAfford, spend } from './economy';
import { HOUR, MIN, log, uid, type GameState } from './state';
import { CREW_ROLES, HEAL_ALONE, HEAL_PER_MEDIC, ROLE_INFO, housing, injuredOf, injuredTotal, morale, population, working, type CrewEvent, type CrewJobKind, type CrewRole, type CrewState } from './crewstate';
import * as Rx from './minigames/reactor';

export * from './crewstate';

const EVENT_EVERY = 3 * HOUR, MAX_EVENTS = 3;
export const UPKEEP_PER_HEAD = 3; // rations per crew member per hour (the Mess Hall trims it)

export const EVENTS: Record<CrewJobKind, { title: string; text: string; need: Partial<Record<CrewRole, number>>; minutes: number; reward: (mc: number) => Grant[]; icon: string }> = {
  hull: { title: 'Hull breach', text: 'A corridor seam is weeping seawater. Engineers can weld it shut.', need: { engineer: 2 }, minutes: 10, icon: '🛠', reward: (mc) => [{ type: 'resources', bag: { obsidian: 2500 * mc, ventgas: 800 * mc } }] },
  equipment: { title: 'Sonar array failure', text: 'The long-range array is down. A scientist and an engineer can recalibrate it.', need: { scientist: 1, engineer: 1 }, minutes: 8, icon: '📡', reward: (mc) => [{ type: 'acceleratorMinutes', amount: 20 + mc * 2 }] },
  rescue: { title: 'Distress beacon', text: 'A castaway pod is pinging from the trench floor. Send divers to bring them in.', need: { diver: 2 }, minutes: 15, icon: '🆘', reward: (mc) => [{ type: 'resources', bag: { rations: 1500 * mc } }] },
  sub: { title: 'Damaged scout sub', text: 'A scout limped home with a cracked ballast tank. An engineer and a sub crew can refit it.', need: { engineer: 1, subcrew: 1 }, minutes: 12, icon: '⚓', reward: (mc) => [{ type: 'resources', bag: { ventgas: 2000 * mc, orichalcum: 60 * mc } }] },
  reactor: { title: 'Reactor instability', text: 'Power is surging through the Magma Core’s conduits. Re-route it by hand.', need: {}, minutes: 0, icon: '⚡', reward: (mc) => [{ type: 'crystals', amount: 10 + Math.floor(mc / 2) }, { type: 'resources', bag: { orichalcum: 80 * mc } }] },
  outbreak: { title: 'Pressure sickness', text: 'Crew in the lower decks are dizzy and slow. Medics can treat them.', need: { medic: 2 }, minutes: 10, icon: '✚', reward: (mc) => [{ type: 'resources', bag: { rations: 1200 * mc, obsidian: 1200 * mc } }] },
};
const mcOf = (s: GameState) => Math.max(1, s.plots.p_magmacore?.level ?? 1);

/** The crew, created on first use: a starting team sized to the Dome. */
export function crew(s: GameState): CrewState {
  if (s.crew) return s.crew;
  const pop = Math.min(housing(s), 6 + mcOf(s));
  const roles = { engineer: 1, scientist: 1, diver: 2, medic: 1, guard: 0, subcrew: 0, worker: Math.max(0, pop - 5) } as Record<CrewRole, number>;
  // The first thing the new crew hears is a distress beacon: the opening rescue.
  s.crew = { roles, busy: { engineer: 0, scientist: 0, diver: 0, medic: 0, guard: 0, subcrew: 0, worker: 0 }, events: [{ id: uid('ev'), kind: 'rescue', at: s.now, until: 0, done: false, seed: 3 }], nextEventAt: s.now + 3 * HOUR, lastTick: s.now, lastGrowth: s.now, fed: true, boostUntil: 0, rescued: 0, resolved: 0 };
  return s.crew;
}
export const upkeep = (s: GameState) => Math.ceil(population(crew(s)) * UPKEEP_PER_HEAD * Math.max(0.5, 1 - ((s.plots.p_messhall?.level ?? 0) * 0.01)));

/** The hourly crew tick (from the main tick): upkeep, growth, events, finished jobs. */
export function tickCrew(s: GameState) {
  if (!s.crew) { if ((s.plots.p_magmacore?.level ?? 1) < 2) return; crew(s); }
  const c = s.crew!;
  // Upkeep, an hour at a time (at most two days at once).
  const hours = Math.min(48, Math.floor((s.now - c.lastTick) / HOUR));
  if (hours > 0) {
    c.lastTick += hours * HOUR;
    const need = upkeep(s) * hours;
    if (s.resources.rations >= need) { s.resources.rations -= need; c.fed = true; } else { s.resources.rations = 0; c.fed = false; }
  }
  // Growth: one new worker an hour while there is room and the crew is content.
  const grow = Math.min(48, Math.floor((s.now - c.lastGrowth) / HOUR));
  if (grow > 0) {
    c.lastGrowth += grow * HOUR;
    const m = moraleNow(s);
    if (c.fed && m >= 55) { const room = housing(s) - population(c); const add = Math.max(0, Math.min(room, grow)); if (add) { c.roles.worker += add; log(s, `${add} new worker${add === 1 ? '' : 's'} joined the Dome.`); } }
  }
  // Events turn up every few hours; at most three wait at once. They never expire.
  while (s.now >= c.nextEventAt) {
    if (c.events.length < MAX_EVENTS) {
      const kinds: CrewJobKind[] = ['hull', 'equipment', 'rescue', 'sub', 'reactor', 'outbreak'];
      const seed = (Math.imul(c.resolved + c.events.length + 7, 0x9e3779b1) ^ Math.floor(c.nextEventAt / MIN)) | 0;
      const kind = kinds[Math.abs(seed) % kinds.length];
      c.events.push({ id: uid('ev'), kind, at: c.nextEventAt, until: 0, done: false, seed });
    }
    c.nextEventAt += EVENT_EVERY;
  }
  healCrew(s, c);
  // Jobs that finished: the crew come back and the event waits to be claimed. Hazard jobs (hull, reactor, outbreak)
  // sometimes hurt one of the crew who went, unless a medic is on duty (never while you are simply away: only jobs
  // you sent people on, and raids that break your dome, cause injuries).
  for (const e of c.events) if (e.until && !e.done && s.now >= e.until) {
    if (!e.hurt && HAZARDS.has(e.kind) && Math.abs(e.seed) % 3 === 0 && working(s, c, 'medic') === 0) { e.hurt = true; injure(s, c, e.seed, 'a hazard job'); }
    e.done = true; for (const [r, n] of Object.entries(EVENTS[e.kind].need) as [CrewRole, number][]) c.busy[r] = Math.max(0, c.busy[r] - n); }
}
const moraleNow = (s: GameState) => morale(s, crew(s)).value;

const HAZARDS = new Set<CrewJobKind>(['hull', 'reactor', 'outbreak']);
/** A raid broke through the dome: one or two crew are hurt (core/realpvp.ts). */
export function injureCrew(s: GameState, n: number, cause: string) { const c = s.crew; if (!c) return; for (let i = 0; i < n; i++) injure(s, c, i * 7 + Math.floor(s.now / 60_000), cause); }
/** One crew member is hurt: a free head of the most numerous role (never one away on a job). */
function injure(s: GameState, c: CrewState, seed: number, cause: string) {
  const free = CREW_ROLES.filter((r) => c.roles[r] - c.busy[r] - injuredOf(c, r) > 0);
  if (!free.length) return;
  free.sort((a, b) => (c.roles[b] - injuredOf(c, b)) - (c.roles[a] - injuredOf(c, a)) || Math.abs(seed % 7) - 3);
  const r = free[0]; (c.injured ??= {})[r] = injuredOf(c, r) + 1;
  c.lastHeal ??= s.now;
  log(s, `✚ A ${ROLE_INFO[r].name.toLowerCase()} was hurt in ${cause}. They are in the Sickbay.`);
}
/** Discharge patients: one per HEAL_PER_MEDIC per medic on duty, or one per HEAL_ALONE without medics. */
export function healCrew(s: GameState, c: CrewState) {
  if (!injuredTotal(c)) { c.lastHeal = s.now; return; }
  const medics = working(s, c, 'medic'), every = medics ? HEAL_PER_MEDIC / medics : HEAL_ALONE;
  let since = s.now - (c.lastHeal ?? s.now);
  while (since >= every && injuredTotal(c) > 0) {
    const r = CREW_ROLES.filter((x) => injuredOf(c, x) > 0).sort((a, b) => injuredOf(c, b) - injuredOf(c, a))[0];
    c.injured![r] = injuredOf(c, r) - 1; if (!c.injured![r]) delete c.injured![r];
    since -= every; c.lastHeal = (c.lastHeal ?? s.now) + every;
  }
  if (!injuredTotal(c)) c.lastHeal = s.now;
}
/** When the next patient walks out of the Sickbay (0 if nobody is hurt). */
export function nextDischarge(s: GameState): number {
  const c = s.crew; if (!c || !injuredTotal(c)) return 0;
  const medics = working(s, c, 'medic'), every = medics ? HEAL_PER_MEDIC / medics : HEAL_ALONE;
  return (c.lastHeal ?? s.now) + every;
}

type R = { ok: true } | { ok: false; reason: string };
export const trainCost = (s: GameState, r: CrewRole) => ({ orichalcum: 40 * (crew(s).roles[r] + 1), rations: 300 * (crew(s).roles[r] + 1) });
/** Train a worker into a specialist. */
export function trainCrew(s: GameState, r: CrewRole): R {
  const c = crew(s);
  if (!CREW_ROLES.includes(r) || r === 'worker') return { ok: false, reason: 'Unknown role' };
  if (c.roles.worker - c.busy.worker <= 0) return { ok: false, reason: 'No free worker to train' };
  const cost = trainCost(s, r);
  if (!canAfford(s, cost)) return { ok: false, reason: 'Not enough resources' };
  spend(s, cost);
  c.roles.worker--; c.roles[r]++;
  return { ok: true };
}
/** Send a specialist back to general work (free). */
export function demoteCrew(s: GameState, r: CrewRole): R {
  const c = crew(s);
  if (!CREW_ROLES.includes(r) || r === 'worker') return { ok: false, reason: 'Unknown role' };
  if (c.roles[r] - c.busy[r] <= 0) return { ok: false, reason: `No free ${ROLE_INFO[r].name.toLowerCase()} to reassign` };
  c.roles[r]--; c.roles.worker++;
  return { ok: true };
}
/** Dispatch the crew an event needs. */
export function sendCrew(s: GameState, id: string): R {
  const c = crew(s), e = c.events.find((x) => x.id === id);
  if (!e || e.until || e.done) return { ok: false, reason: 'That job is already under way' };
  const def = EVENTS[e.kind];
  if (e.kind === 'reactor') return { ok: false, reason: 'Re-route the reactor by hand' };
  for (const [r, n] of Object.entries(def.need) as [CrewRole, number][]) if (c.roles[r] - c.busy[r] < n) return { ok: false, reason: `Needs ${n} free ${n === 1 ? ROLE_INFO[r].name.toLowerCase() : ROLE_INFO[r].plural.toLowerCase()}` };
  for (const [r, n] of Object.entries(def.need) as [CrewRole, number][]) c.busy[r] += n;
  e.until = s.now + def.minutes * MIN;
  return { ok: true };
}
/** Claim a finished job: its rewards, a morale lift, and for a rescue, castaways who join the crew. */
export function claimCrew(s: GameState, id: string): (R & { grants?: Grant[]; castaways?: number }) {
  const c = crew(s), i = c.events.findIndex((x) => x.id === id), e = c.events[i];
  if (!e || !e.done) return { ok: false, reason: 'Nothing to claim yet' };
  const grants = EVENTS[e.kind].reward(mcOf(s));
  applyGrants(s, grants);
  let castaways = 0;
  if (e.kind === 'rescue') { castaways = Math.max(0, Math.min(2 + (Math.abs(e.seed) % 3), housing(s) - population(c))); c.roles.worker += castaways; c.rescued += castaways; s.stats.rescues = (s.stats.rescues ?? 0) + 1; }
  c.events.splice(i, 1); c.resolved++; c.boostUntil = s.now + 6 * HOUR;
  log(s, `${EVENTS[e.kind].title} handled${castaways ? `: ${castaways} castaway${castaways === 1 ? '' : 's'} joined the crew` : ''}.`);
  return { ok: true, grants, castaways };
}
/** Reactor instability: the grid for this event (small, seeded by the event). */
export const reactorGridLevel = (e: CrewEvent) => 1 + (Math.abs(e.seed) % 4);
export function fixReactor(s: GameState, id: string, moves: unknown): (R & { grants?: Grant[] }) {
  const c = crew(s), e = c.events.find((x) => x.id === id);
  if (!e || e.kind !== 'reactor' || e.done) return { ok: false, reason: 'No reactor fault there' };
  if (!Array.isArray(moves) || moves.length > Rx.RX_MAX_MOVES) return { ok: false, reason: 'Invalid repair' };
  const g = Rx.buildGrid(e.seed, reactorGridLevel(e));
  for (const mv of moves) if (!Array.isArray(mv) || mv.length !== 2 || !Number.isInteger(mv[0]) || !Number.isInteger(mv[1]) || !Rx.applyMove(g, [mv[0], mv[1]])) return { ok: false, reason: 'Invalid repair' };
  if (!Rx.powered(g).complete) return { ok: false, reason: 'Some modules are still dark' };
  e.done = true; e.until = s.now;
  return claimCrew(s, id);
}
