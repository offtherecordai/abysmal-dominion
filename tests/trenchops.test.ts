import { describe, expect, it } from 'vitest';
import { DAY, HOUR, MIN, dayIndex, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import * as X from '../src/core/sublevel';
import * as Ar from '../src/core/ops/crucible';
import * as Dv from '../src/core/ops/rogueliteDive';
import * as So from '../src/core/ops/sonarSalvage';
import * as Tr from '../src/core/ops/leviathanTrial';
import { ops } from '../src/core/ops/state';
import { UNCONTESTED_WIN, battleStartAfter, citadelOf, citadelTile, decreeToday } from '../src/core/citadel';
import { DECREES, reignPct, yourTitle } from '../src/core/reign';
import { pendingMail, claimMail } from '../src/platform/liveops';

const T0 = Date.UTC(2026, 11, 6, 12);
function game(): GameState { const s = newGame(T0); s.quests.chapter = 4; return s; } // the Depths modes are open from Chapter 4
function hero(s: GameState, id: string, level = 1, stars = 1) { s.heroes[id] = { id, stars, step: (stars - 1) * 5, level, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} }; }
function strong(s: GameState) {
  for (const id of ['gideon', 'soren', 'mara', 'silas', 'caspian']) hero(s, id, 60, 5);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 5000;
  X.setFormation(s, X.autoFormation(s));
}
/** Play a battle the way the screen does on Auto: tap each Ultimate when it is charged. */
function autoTaps(b: { done: boolean; allies(): { i: number }[]; ready(i: number): boolean; tap(i: number): void; step(): void; taps: [number, number][] }) {
  while (!b.done) { for (const u of b.allies()) if (b.ready(u.i)) b.tap(u.i); b.step(); }
  return b.taps;
}

describe('Abyssal Crucible', () => {
  it('rank tiers follow the rating', () => {
    expect(Ar.TIERS[Ar.tierOf(1000)].name).toBe('Trench Initiate');
    expect(Ar.TIERS[Ar.tierOf(1250)].name).toBe('Hadal Vanguard');
    expect(Ar.TIERS[Ar.tierOf(1600)].name).toBe('Abyssal Commander');
    expect(Ar.TIERS[Ar.tierOf(1900)].name).toBe('Leviathan Slayer');
    expect(Ar.TIERS[Ar.tierOf(2500)].name).toBe('Lord Abyss Contender');
  });
  it('four simulated rivals near your rating, the same on every machine, changed by Refresh (5 s cooldown)', () => {
    const s = game(); strong(s);
    const a = Ar.botOpponents(s), b = Ar.botOpponents(structuredClone(s));
    expect(a.map((o) => o.id)).toEqual(b.map((o) => o.id));
    expect(a.map((o) => o.units.map((u) => u.id).join())).toEqual(b.map((o) => o.units.map((u) => u.id).join()));
    expect(a).toHaveLength(Ar.RIVALS);
    for (const o of a) { expect(o.units).toHaveLength(5); expect(Math.abs(o.rating - s.crucible.rating)).toBeLessThan(360); }
    expect(runCommand(s, { t: 'ocruciblerefresh' }).ok).toBe(true);
    expect(runCommand(s, { t: 'ocruciblerefresh' }).ok).toBe(false);
    expect(Ar.botOpponents(s)[0].id).not.toBe(a[0].id);
    s.now += 5_001;
    expect(runCommand(s, { t: 'ocruciblerefresh' }).ok).toBe(true);
  });
  it('five free challenges a day, more with Sonar Passes; wins pay tokens and move the rating; the server replays the taps', () => {
    const s = game(); strong(s);
    const before = s.crucible.rating;
    for (let i = 0; i < Ar.CRUCIBLE_DAILY; i++) {
      const b = Ar.crucibleBattle(s, Ar.botOpponent(s, 0)); const taps = autoTaps(b);
      const local = b.won;
      const r = runCommand(s, { t: 'ocrucible', a: [0, taps] });
      expect(r.ok, r.reason).toBe(true);
      expect(r.won).toBe(local);
    }
    expect(s.crucible.rating).not.toBe(before);
    expect(Ar.attemptsLeft(s)).toBe(0);
    expect(runCommand(s, { t: 'ocrucible', a: [0, []] }).reason).toMatch(/No Crucible battles left/);
    s.crystals = 1000;
    expect(runCommand(s, { t: 'ocruciblepass' }).ok).toBe(true);
    expect(s.crystals).toBe(1000 - Ar.PASS_CRYSTALS[0]);
    expect(Ar.attemptsLeft(s)).toBe(1);
    if (s.stats.crucibleWins) expect(ops(s).crucible.tokens).toBeGreaterThan(0);
    // Next UTC day: the free challenges are back and the daily payout lands.
    s.now = (dayIndex(s.now) + 1) * DAY + MIN;
    const crystals = s.crystals;
    expect(Ar.attemptsLeft(s)).toBe(Ar.CRUCIBLE_DAILY);
    runCommand(s, { t: 'ocruciblepay' });
    expect(s.crystals).toBeGreaterThan(crystals);
  });
  it('separate attack and defense squads; the defense squad is what other commanders fight', () => {
    const s = game(); strong(s);
    expect(runCommand(s, { t: 'ocruciblesquad', a: ['defense', ['gideon', 'soren', '', '', '']] }).ok).toBe(true);
    expect(runCommand(s, { t: 'ocruciblesquad', a: ['attack', ['mara', '', 'silas', '', '']] }).ok).toBe(true);
    expect(Ar.defenseUnits(s).map((u) => u.id)).toEqual(['gideon', 'soren']);
    expect(Ar.defenseUnits(s).every((u) => u.side === 'e')).toBe(true);
    expect(Ar.attackUnits(s).map((u) => u.id)).toEqual(['mara', 'silas']);
    const opp = Ar.realOpponent(s, '00000000-0000-0000-0000-00000000abcd', 'Rival', 'RVL');
    expect(opp.real).toBe(true); expect(opp.front).toEqual(['gideon', 'soren']);
    expect(runCommand(s, { t: 'ocruciblesquad', a: ['attack', ['mara', 'mara', '', '', '']] }).ok).toBe(false);
  });
  it('the Exchange spends tokens with weekly limits', () => {
    const s = game();
    ops(s).crucible.tokens = 1000;
    expect(runCommand(s, { t: 'ocrucibleshop', a: ['manuals'] }).ok).toBe(true);
    expect(ops(s).crucible.tokens).toBe(910);
    expect(X.exp(s).manuals).toBeGreaterThanOrEqual(30);
    ops(s).crucible.tokens = 100;
    expect(runCommand(s, { t: 'ocrucibleshop', a: ['mythic_chest'] }).reason).toMatch(/Need/);
  });
});

describe('Deep-Core Dive', () => {
  it('three floors of twelve branching nodes, the same map for everyone in a 48-hour cycle', () => {
    const m = Dv.floorMap(5, 1);
    expect(m).toHaveLength(12);
    expect(m.filter((n) => n.kind === 'boss')).toHaveLength(1);
    expect(JSON.stringify(Dv.floorMap(5, 1))).toBe(JSON.stringify(m));
    for (const n of m) if (n.layer > 0) expect(m.some((p) => p.next.includes(n.id))).toBe(true);
  });
  it('fights carry hull and energy, wins draft relics that stack, and the run resets with the cycle', () => {
    const s = game(); strong(s);
    expect(runCommand(s, { t: 'odive' }).ok).toBe(true);
    const run = Dv.dive(s)!;
    const first = Dv.openNodes(run)[0];
    const b = Dv.diveBattle(s, first.id)!; const taps = autoTaps(b);
    const r = runCommand(s, { t: 'odivenode', a: [first.id, taps] });
    expect(r.ok, r.reason).toBe(true);
    expect(r.won).toBe(true);
    expect(Object.keys(run.heroes).length).toBeGreaterThan(0);
    expect(run.draft).toHaveLength(3);
    expect(ops(s).dive.pearls).toBe(Dv.PEARLS.skirmish);
    expect(runCommand(s, { t: 'odivenode', a: [Dv.nodesOf(run)[5].id, []] }).ok).toBe(false); // finish the draft first
    expect(runCommand(s, { t: 'odiverelic', a: [run.draft![0]] }).ok).toBe(true);
    expect(run.relics).toHaveLength(1);
    s.now += Dv.CYCLE_MS;
    expect(Dv.dive(s)).toBeNull();
  });
  it('a Thermal Vent heals or revives once, and fallen heroes cannot rejoin until then', () => {
    const s = game(); strong(s);
    runCommand(s, { t: 'odive' });
    const run = Dv.dive(s)!;
    run.heroes.gideon = { hp: 0, energy: 0 }; run.heroes.soren = { hp: 0.3, energy: 10 };
    expect(Dv.setDiveSquad(s, ['gideon', '', '', '', '']).ok).toBe(false);
    const vent = Dv.nodesOf(run).find((n) => n.kind === 'vent');
    if (!vent) return; // this cycle's floor has no vent
    run.path = [Dv.nodesOf(run).find((n) => n.next.includes(vent.id))?.id ?? '', vent.id].filter(Boolean);
    expect(runCommand(s, { t: 'odivevent', a: ['revive', 'gideon'] }).ok).toBe(true);
    expect(run.heroes.gideon.hp).toBeCloseTo(0.4);
    expect(runCommand(s, { t: 'odivevent', a: ['heal', ''] }).reason).toMatch(/spent/);
  });
  it('the Dive Armory takes Abyssal Pearls', () => {
    const s = game();
    ops(s).dive.pearls = 100;
    expect(runCommand(s, { t: 'odiveshop', a: ['manuals'] }).ok).toBe(true);
    expect(ops(s).dive.pearls).toBe(60);
  });
});

describe('Sonar Salvage', () => {
  it('a seeded 7 × 7 seabed: rings tell what lies next door', () => {
    const cells = So.layout(1234, 1);
    expect(cells).toHaveLength(49);
    expect(cells.filter((c) => c === 'beacon')).toHaveLength(1);
    expect(cells.filter((c) => c === 'cache')).toHaveLength(5);
    expect(cells.filter((c) => c === 'mine')).toHaveLength(5);
    for (let i = 0; i < 49; i++) {
      const n = So.neighbours(i).map((k) => cells[k]);
      expect(So.ringOf(cells, i)).toBe(n.includes('mine') ? 'red' : n.includes('cache') || n.includes('beacon') ? 'purple' : 'teal');
    }
  });
  it('8 charges and 2 claws a day; a mine costs an extra charge; caches are lifted with a claw', () => {
    const s = game();
    const o = So.sonar(s), cells = So.cellsOf(s);
    expect(o.charges).toBe(8); expect(o.claws).toBe(2);
    const mine = cells.indexOf('mine'), cache = cells.indexOf('cache');
    expect(runCommand(s, { t: 'osonar', a: [mine] }).name).toMatch(/^mine:/);
    expect(o.charges).toBe(6);
    expect(runCommand(s, { t: 'osonar', a: [mine] }).ok).toBe(false);
    expect(runCommand(s, { t: 'oclaw', a: [cache] }).ok).toBe(false); // not found yet
    runCommand(s, { t: 'osonar', a: [cache] });
    const res = s.resources.orichalcum;
    expect(runCommand(s, { t: 'oclaw', a: [cache] }).ok).toBe(true);
    expect(o.claws).toBe(1);
    expect(o.taken).toContain(cache);
    void res;
    s.now = (dayIndex(s.now) + 1) * DAY + MIN;
    expect(So.sonar(s).charges).toBe(8);
  });
  it('the Master Beacon opens the next depth', () => {
    const s = game();
    const cells = So.cellsOf(s), crystals = s.crystals;
    expect(runCommand(s, { t: 'odescend' }).ok).toBe(false);
    runCommand(s, { t: 'osonar', a: [cells.indexOf('beacon')] });
    expect(s.crystals).toBeGreaterThan(crystals);
    expect(runCommand(s, { t: 'odescend' }).ok).toBe(true);
    expect(So.sonar(s).depth).toBe(2);
    expect(So.sonar(s).revealed).toHaveLength(0);
  });
});

describe('Leviathan Trial', () => {
  it('a daily rotation of three Leviathans', () => {
    expect(new Set([0, 1, 2].map((d) => Tr.bossOfDay(d).id)).size).toBe(3);
  });
  it('an unkillable boss, a 90-second score attack, three attempts, Quick Blitz at 95% after one fought run', () => {
    const s = game(); strong(s);
    expect(runCommand(s, { t: 'oblitz' }).ok).toBe(false);
    const b = Tr.trialBattle(s); const taps = autoTaps(b);
    expect(b.timeout || b.done).toBe(true);
    const r = runCommand(s, { t: 'otrial', a: [taps] });
    expect(r.ok, r.reason).toBe(true);
    expect(Number(r.name)).toBe(Math.floor(b.dealt));
    expect(Tr.trial(s).best).toBe(Math.floor(b.dealt));
    expect(Tr.trial(s).best).toBeGreaterThan(0);
    const blitz = runCommand(s, { t: 'oblitz' });
    expect(Number(blitz.name)).toBe(Math.floor(Tr.trial(s).best * Tr.BLITZ_SHARE));
    runCommand(s, { t: 'oblitz' });
    expect(runCommand(s, { t: 'oblitz' }).reason).toMatch(/No Trial attempts/);
  });
  it('threshold chests open once on the day\'s best', () => {
    const s = game(); strong(s);
    const b = Tr.trialBattle(s); autoTaps(b);
    runCommand(s, { t: 'otrial', a: [b.taps] });
    const opened = Tr.trial(s).chests.length;
    expect(opened).toBe(Tr.THRESHOLDS.filter((t) => Tr.trial(s).best >= t.at).length);
  });
  it('finished days are paid by mail (solo and Covenant ranks), once', () => {
    const s = game(); strong(s);
    Tr.trial(s).best = 50_000;
    s.now = (dayIndex(s.now) + 1) * DAY + MIN;
    const days = Tr.unpaidDays(s);
    expect(days).toEqual([dayIndex(T0)]);
    Tr.mailTrialPayout(s, days[0], 2, 1);
    expect(Tr.unpaidDays(s)).toEqual([]);
    const mail = pendingMail(s).filter((m) => m.id.startsWith('trial-'));
    expect(mail).toHaveLength(2);
    const crystals = s.crystals;
    expect(claimMail(s, mail[0].id)).toBe(true);
    expect(s.crystals).toBeGreaterThan(crystals);
    expect(claimMail(s, mail[0].id)).toBe(false);
    expect(Tr.covenantStandings([{ score: 5, cov: 'a' }, { score: 7, cov: 'b' }, { score: 4, cov: 'a' }]).map((c) => c.cov)).toEqual(['a', 'b']);
  });
});

describe('Sunken Citadel Conquest', () => {
  const start = (s: GameState) => battleStartAfter(s.createdAt);
  it('every 14 days, with four Relay Towers in play', () => {
    const s = game(); advance(s, s.now);
    advance(s, start(s) + 2 * HOUR);
    const b = citadelOf(s).live!;
    expect(b.towers).toHaveLength(4);
    expect(b.towers!.some(Boolean)).toBe(true);
  });
  it('three hours uncontested wins outright', () => {
    const s = game(); advance(s, s.now);
    advance(s, start(s) + MIN);
    const b = citadelOf(s).live!;
    const rival = s.world.pacts[0].id;
    // A Covenant that holds everything and is never challenged.
    s.world.pacts = [s.world.pacts[0]];
    b.holder = rival; citadelTile(s)!.owner = rival; b.towers = [rival, rival, rival, rival];
    advance(s, start(s) + UNCONTESTED_WIN + 30 * MIN);
    const c = citadelOf(s);
    expect(c.live).toBeNull();
    expect(c.reign?.covenant).toBe(rival);
    expect(s.log.some((l) => l.text.includes('three hours uncontested'))).toBe(true);
  });
  it('the Command Panel: a decree reaches everyone for the day; titles buff or brand their holder', () => {
    const s = game();
    s.citadel = { cycle: 0, live: null, reign: { cycle: 0, covenant: 'player', tag: 'DPL', name: 'Deep Lanterns', lord: s.commander, you: true, crownedAt: s.now, held: 0 }, tributeDay: -1, history: [] };
    s.covenant = { ...s.covenant, founded: true };
    expect(decreeToday(s)).toBeNull();
    const before = reignPct(s, 'research');
    expect(runCommand(s, { t: 'citdecree', a: ['research'] }).ok).toBe(true);
    expect(reignPct(s, 'research')).toBe(before + DECREES.research.pct);
    expect(runCommand(s, { t: 'citdecree', a: ['build'] }).ok).toBe(false); // one a day
    expect(runCommand(s, { t: 'cittitle', a: ['engineer', 'player'] }).ok).toBe(true);
    expect(yourTitle(s)).toBe('engineer');
    expect(reignPct(s, 'build')).toBe(10);
    expect(runCommand(s, { t: 'cittitle', a: ['marked', 'player'] }).ok).toBe(false);
    const crystals = s.crystals;
    expect(runCommand(s, { t: 'citspoils', a: ['player'] }).ok).toBe(true);
    expect(s.crystals).toBeGreaterThan(crystals);
    expect(runCommand(s, { t: 'citspoils', a: ['player'] }).ok).toBe(false);
    expect(runCommand(s, { t: 'citspoils', a: ['Mara Deepwell'] }).ok).toBe(true);
    s.now += DAY;
    expect(reignPct(s, 'research')).toBe(before);
  });
  it('only Lord Abyss sits at the Command Panel', () => {
    const s = game();
    expect(runCommand(s, { t: 'citdecree', a: ['train'] }).ok).toBe(false);
  });
});

describe('Trench Ops save', () => {
  it('every counter and run survives a save and load', () => {
    const s = game(); strong(s);
    runCommand(s, { t: 'odive' });
    runCommand(s, { t: 'osonar', a: [3] });
    ops(s).crucible.tokens = 77;
    const back = deserialize(serialize(s))!;
    expect(ops(back).crucible.tokens).toBe(77);
    expect(ops(back).dive.run?.floor).toBe(1);
    expect(ops(back).sonar.revealed).toContain(3);
  });
  it('older saves without Trench Ops load with fresh state', () => {
    const s = game();
    const raw = JSON.parse(serialize(s)); delete raw.ops;
    const back = deserialize(JSON.stringify(raw))!;
    expect(ops(back).crucible.defense).toHaveLength(5);
    expect(ops(back).sonar.depth).toBe(1);
  });
});

describe('Chapter gates hold in the rules (server-side), not just on screen', () => {
  it('a Chapter 1 commander cannot start the Crucible, a Dive, the Trial or Sonar Salvage', () => {
    const s = newGame(T0);
    for (const t of ['ocrucible', 'odive', 'otrial', 'osonar']) { const r = runCommand(s, { t, a: [] }); expect(r.ok).toBe(false); expect(r.reason).toMatch(/Opens in Chapter/); }
  });
});
