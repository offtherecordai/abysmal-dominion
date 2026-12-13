import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import * as Cw from '../src/core/crew';
import * as Rx from '../src/core/minigames/reactor';
import { crewPct } from '../src/core/crewstate';

const T0 = 1_700_000_000_000, MIN = 60_000, HOUR = 60 * MIN;
function game() {
  const s = newGame(T0, 4242);
  s.tutorial = { ...s.tutorial, done: true };
  s.plots.p_magmacore.level = 6;
  s.resources = { ...s.resources, obsidian: 1e7, ventgas: 1e7, rations: 1e7, orichalcum: 1e7 };
  advance(s, T0 + 1000);
  return s;
}
const cmd = (s: ReturnType<typeof game>, t: string, ...a: unknown[]) => runCommand(s, { t, a });
function solve(seed: number, level: number): [number, number][] {
  const g = Rx.buildGrid(seed, level), moves: [number, number][] = [];
  g.cells.forEach((c, i) => { if (c.cracked) { Rx.applyMove(g, [i, 1]); moves.push([i, 1]); } });
  const fits = (i: number) => { const x = i % g.w, y = Math.floor(i / g.w), m = Rx.maskOf(g.cells[i]); for (const [dx, dy, b, back] of [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]] as const) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) { if (m & b) return false; continue; } const j = ny * g.w + nx; if (j < i && !!(m & b) !== !!(Rx.maskOf(g.cells[j]) & back)) return false; } return true; };
  const bt = (i: number): boolean => { if (i === g.cells.length) return Rx.powered(g).complete; const c = g.cells[i], st = c.rot; for (let t = 0; t < (c.locked ? 1 : 4); t++) { c.rot = (st + t) % 4; if (fits(i) && bt(i + 1)) return true; } c.rot = st; return false; };
  const before = g.cells.map((c) => c.rot); bt(0);
  g.cells.forEach((c, i) => { for (let t = 0; t < (c.rot - before[i] + 4) % 4; t++) moves.push([i, 0]); });
  return moves;
}

describe('The living Dominion: crew', () => {
  it('a crew forms with the Dome; training a specialist costs resources and gives that role’s bonus', () => {
    const s = game();
    expect(s.crew).toBeTruthy();
    const c = s.crew!, workers = c.roles.worker;
    const before = crewPct(s, 'engineer'), alloy = s.resources.orichalcum;
    expect(cmd(s, 'crewtrain', 'engineer').ok).toBe(true);
    expect(c.roles.worker).toBe(workers - 1);
    expect(s.resources.orichalcum).toBeLessThan(alloy);
    expect(crewPct(s, 'engineer')).toBeGreaterThan(before);
    expect(cmd(s, 'crewdemote', 'engineer').ok).toBe(true);
    expect(c.roles.worker).toBe(workers);
  });
  it('events turn up, never expire, need the right crew, and pay when claimed; rescues bring castaways', () => {
    const s = game();
    advance(s, T0 + 30 * HOUR);
    const c = s.crew!;
    expect(c.events.length).toBe(3); // capped at three; nothing expired or punished meanwhile
    expect(c.events[0].kind).toBe('rescue'); // the opening rescue
    // Give the crew enough hands for any job.
    for (const r of ['engineer', 'scientist', 'diver', 'medic', 'subcrew'] as const) c.roles[r] += 3;
    s.plots.p_quarters = { building: 'quarters', level: 10 };
    for (const e of [...c.events]) {
      if (e.kind === 'reactor') { const r = cmd(s, 'crewreactor', e.id, solve(e.seed, Cw.reactorGridLevel(e))); expect(r.ok).toBe(true); continue; }
      expect(cmd(s, 'crewsend', e.id).ok).toBe(true);
      expect(cmd(s, 'crewclaim', e.id).ok).toBe(false); // not back yet
    }
    const sentIds = c.events.filter((e) => e.until).map((e) => e.id);
    advance(s, s.now + 20 * MIN);
    const pop = Cw.population(c);
    for (const e of c.events.filter((x) => sentIds.includes(x.id))) { const r = cmd(s, 'crewclaim', e.id); expect(r.ok).toBe(true); if (e.kind === 'rescue') expect(Cw.population(c)).toBeGreaterThan(pop); }
    expect(c.events.filter((e) => sentIds.includes(e.id))).toHaveLength(0);
    expect(c.busy.engineer + c.busy.diver + c.busy.medic).toBe(0);
    expect(Cw.morale(s, c).parts.some((p) => p.label === 'Settlement crisis handled')).toBe(true);
  });
  it('a wrong reactor repair is refused; jobs cannot be sent without the crew they need', () => {
    const s = game(), c = s.crew!;
    c.events.push({ id: 'ev_r', kind: 'reactor', at: s.now, until: 0, done: false, seed: 99 }, { id: 'ev_h', kind: 'hull', at: s.now, until: 0, done: false, seed: 5 });
    expect(cmd(s, 'crewreactor', 'ev_r', []).ok).toBe(false);
    c.roles.worker += c.roles.engineer; c.roles.engineer = 0;
    expect(cmd(s, 'crewsend', 'ev_h')).toMatchObject({ ok: false });
  });
  it('the crew eats rations every hour; without food morale (and so every crew bonus) dims, nothing else is lost', () => {
    const s = game(), c = s.crew!;
    const r0 = s.resources.rations;
    advance(s, s.now + 3 * HOUR);
    expect(s.resources.rations).toBeLessThan(r0);
    const fed = Cw.morale(s, c).value;
    // No kelp farms and an empty larder: the next upkeep cannot be met.
    for (const p of Object.values(s.plots)) if (p.building === 'kelpfarm') p.level = 0;
    s.resources.rations = 0;
    advance(s, s.now + 2 * HOUR);
    expect(c.fed).toBe(false);
    expect(Cw.morale(s, c).value).toBeLessThan(fed);
  });
  it('new workers arrive hourly while there is housing and morale', () => {
    const s = game(), c = s.crew!;
    s.plots.p_quarters = { building: 'quarters', level: 10 };
    const p0 = Cw.population(c);
    advance(s, s.now + 5 * HOUR);
    expect(Cw.population(c)).toBeGreaterThan(p0);
    expect(Cw.population(c)).toBeLessThanOrEqual(Cw.housing(s));
  });
});

describe('Medical treatment: injured crew and the Sickbay', () => {
  it('a breached dome hurts crew; the injured give no bonus and lower morale; medics heal them faster', () => {
    const s = game(), c = Cw.crew(s);
    c.roles.engineer = 4; c.roles.medic = 0;
    const before = crewPct(s, 'engineer'), m0 = Cw.morale(s, c).value;
    Cw.injureCrew(s, 2, 'a test raid');
    expect(Cw.injuredTotal(c)).toBe(2);
    expect(Cw.morale(s, c).value).toBeLessThan(m0);
    if (Cw.injuredOf(c, 'engineer')) expect(crewPct(s, 'engineer')).toBeLessThan(before);
    // No medic: one patient per 12 hours.
    advance(s, s.now + 11 * HOUR); expect(Cw.injuredTotal(c)).toBe(2);
    advance(s, s.now + 2 * HOUR); expect(Cw.injuredTotal(c)).toBe(1);
    // Two medics on duty: one patient an hour.
    c.roles.medic = 2; Cw.healCrew(s, c);
    advance(s, s.now + 70 * MIN);
    expect(Cw.injuredTotal(c)).toBe(0);
    expect(Cw.nextDischarge(s)).toBe(0);
  });
});
