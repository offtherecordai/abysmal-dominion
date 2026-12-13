import { describe, expect, it } from 'vitest';
import { BANNED, BANNED_WORDS, rot13 } from './banned';
import { newGame, type GameState } from '../src/core/state';
import { runCommand } from '../src/core/commands';
import * as X from '../src/core/sublevel';
import { ExpBattle, type UnitSpec } from '../src/core/expsim';
import { deserialize, serialize } from '../src/core/save';
import { FAST_SALVAGE_CRYSTALS, SALVAGE_CAP_HOURS, chapterOf, isBossStage, isGuardStage, nodeOf, stageDef, stageLabel } from '../src/data/sublevel';
import { applyGrant } from '../src/core/grants';

const T0 = Date.UTC(2026, 11, 6, 12);
const H = 3600_000;
function game(): GameState { return newGame(T0); }
function hero(s: GameState, id: string, level = 1, stars = 1) { s.heroes[id] = { id, stars, step: (stars - 1) * 5, level, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} }; }
/** Fight on Auto the way the battle screen does: tap each Ultimate as soon as it is charged, then send the taps. */
function liveFight(s: GameState, g: number) {
  const b = X.battleFor(s, g, { manual: true });
  while (!b.done) { for (const u of b.allies()) if (b.ready(u.i)) b.tap(u.i); b.step(); }
  return { local: b.won, r: runCommand(s, { t: 'xfight', a: [g, 'manual', b.taps] }) };
}
function strong(s: GameState) {
  for (const id of ['gideon', 'soren', 'mara', 'silas', 'caspian']) hero(s, id, 60, 5);
  for (const c of ['ironclad', 'rifleman', 'sapper', 'rally'] as const) s.troops[c] = 5000;
}

describe('depth strata numbering', () => {
  it('20 nodes a chapter, guards every 5th, Leviathans every 10th', () => {
    expect(stageLabel(1)).toBe('1-1');
    expect(stageLabel(20)).toBe('1-20');
    expect(stageLabel(21)).toBe('2-1');
    expect(chapterOf(40)).toBe(2); expect(nodeOf(40)).toBe(20);
    expect(isGuardStage(5)).toBe(true); expect(isGuardStage(15)).toBe(true); expect(isGuardStage(10)).toBe(false);
    expect(isBossStage(10)).toBe(true); expect(isBossStage(20)).toBe(true);
    expect(stageDef(10).enemies.some((e) => e.boss === 'boss')).toBe(true);
    expect(stageDef(301).enemies.length).toBe(5);
  });
  it('keeps getting harder with no end', () => {
    expect(X.stagePower(41)).toBeGreaterThan(X.stagePower(21));
    expect(X.stagePower(1000)).toBeGreaterThan(X.stagePower(500));
  });
});

describe('the battle engine', () => {
  it('is deterministic: the server replays the same fight from the same taps', () => {
    const s = game(); strong(s);
    const a = X.battleFor(s, 30, { manual: true }), taps: [number, number][] = [];
    while (!a.done) { for (const u of a.allies()) if (a.ready(u.i)) a.tap(u.i); a.step(); }
    taps.push(...a.taps);
    const b = X.battleFor(s, 30, { manual: true, taps });
    const r = b.finish();
    expect(r.won).toBe(a.won);
    expect(r.ticks).toBe(a.tick);
    expect(b.units.map((u) => Math.round(u.hp))).toEqual(a.units.map((u) => Math.round(u.hp)));
  });
  it('the counter triangle: +15% dealt when the class beats the target', () => {
    const unit = (side: 'a' | 'e', cls: UnitSpec['cls'], slot = 0): UnitSpec => ({ side, slot, id: cls, name: cls, cls, sprite: '', maxHp: 1e9, atk: 1000, def: 0 });
    const firstHit = (atk: UnitSpec['cls'], target: UnitSpec['cls']) => {
      const b = new ExpBattle([unit('a', atk), unit('e', target)], 7);
      for (;;) { const ev = b.step().find((e) => e.k === 'hit' && e.a === 0); if (ev && ev.k === 'hit') return ev; }
    };
    const neutral = firstHit('ironclad', 'rally'), strongHit = firstHit('ironclad', 'rifleman'), weakHit = firstHit('ironclad', 'sapper');
    expect(strongHit.adv).toBe(1); expect(weakHit.adv).toBe(-1); expect(neutral.adv).toBe(0);
    const base = (h: typeof neutral) => (h.dmg + h.shield) / (h.crit ? 1.6 : 1);
    expect(base(strongHit)).toBeGreaterThan(base(neutral) * 1.04);
    expect(base(weakHit)).toBeLessThan(base(neutral) * 0.96);
  });
  it('Manual mode holds Ultimates until tapped; Auto fires them', () => {
    const s = game(); strong(s);
    const auto = X.battleFor(s, 20), manual = X.battleFor(s, 20, { manual: true });
    let autoUlts = 0, manualUlts = 0;
    for (let i = 0; i < 300; i++) { autoUlts += auto.step().filter((e) => e.k === 'ult' && auto.units[e.a].side === 'a').length; manualUlts += manual.step().filter((e) => e.k === 'ult' && manual.units[e.a].side === 'a').length; }
    expect(autoUlts).toBeGreaterThan(0);
    expect(manualUlts).toBe(0);
  });
  it('a stage not won in 90 seconds is lost', () => {
    const tank = (side: 'a' | 'e'): UnitSpec => ({ side, slot: 0, id: 'x', name: 'x', cls: 'ironclad', sprite: '', maxHp: 1e12, atk: 1, def: 1000 });
    const r = new ExpBattle([tank('a'), tank('e')], 1).finish();
    expect(r.won).toBe(false); expect(r.timeout).toBe(true); expect(r.ticks).toBe(900);
  });
});

describe('fighting stages', () => {
  it('a brand-new commander with only the starting hero clears 1-1, live or on Auto', () => {
    const s = game();
    const { r } = liveFight(s, 1);
    expect(r).toMatchObject({ ok: true, won: true, name: 'first' });
    expect(s.sublevel.stage).toBe(1);
    const t = game();
    expect(runCommand(t, { t: 'xfight', a: [1, 'auto'] })).toMatchObject({ ok: true, won: true });
  });
  it('pays the first clear once; replays are free and pay nothing', () => {
    const s = game(); strong(s);
    const crystals = s.crystals;
    expect(liveFight(s, 1).r.name).toBe('first');
    expect(s.crystals).toBe(crystals); // 1-1 pays materials, not Crystals
    const res = s.resources.obsidian;
    const again = liveFight(s, 1).r;
    expect(again).toMatchObject({ ok: true, won: true });
    expect(again.name).toBeUndefined();
    expect(s.resources.obsidian).toBe(res);
  });
  it('the local result matches the authoritative one', () => {
    const s = game(); strong(s);
    for (let g = 1; g <= 12; g++) { const { local, r } = liveFight(s, g); expect(r.won).toBe(local); }
  });
  it('no skipping ahead, and no squad no battle', () => {
    const s = game();
    expect(runCommand(s, { t: 'xfight', a: [3, 'auto'] }).ok).toBe(false);
    s.heroes = {};
    expect(runCommand(s, { t: 'xfight', a: [1, 'auto'] }).reason).toMatch(/hero/);
  });
  it('Quick Battle opens at 125% of the recommended power', () => {
    const s = game();
    expect(X.canQuick(s, 1)).toBe(X.squadPower(s) >= X.stagePower(1) * 1.25);
    strong(s);
    expect(X.canQuick(s, 1)).toBe(true);
    expect(runCommand(s, { t: 'xfight', a: [1, 'quick'] })).toMatchObject({ ok: true, won: true });
    const weak = game();
    expect(runCommand(weak, { t: 'xfight', a: [10, 'quick'] }).ok).toBe(false);
  });
  it('rejects malformed taps', () => {
    const s = game();
    expect(runCommand(s, { t: 'xfight', a: [1, 'manual', [[1, 9]]] }).ok).toBe(false);
    expect(runCommand(s, { t: 'xfight', a: [1, 'manual', 'x'] }).ok).toBe(false);
    expect(runCommand(s, { t: 'xfight', a: [1, 'sideways'] }).ok).toBe(false);
  });
  it('two losses in a row on a boss node bring the Upgrade Squad hint, never a lock', () => {
    const s = game();
    s.sublevel.stage = 9;
    expect(X.showUpgradeHint(s)).toBe(false);
    runCommand(s, { t: 'xfight', a: [10, 'auto'] });
    runCommand(s, { t: 'xfight', a: [10, 'auto'] });
    expect(s.sublevel.lost).toEqual({ g: 10, n: 2 });
    expect(X.showUpgradeHint(s)).toBe(true);
    expect(runCommand(s, { t: 'xfight', a: [10, 'auto'] }).ok).toBe(true);
  });
});

describe('the squad', () => {
  it('saves 5 slots, rejects duplicates and heroes not recruited', () => {
    const s = game(); hero(s, 'mara'); hero(s, 'bram');
    expect(runCommand(s, { t: 'xformation', a: [['bram', '', 'mara', '', 'rory']] }).ok).toBe(true);
    expect(X.formation(s)).toEqual(['bram', '', 'mara', '', 'rory']);
    expect(runCommand(s, { t: 'xformation', a: [['bram', 'bram']] }).ok).toBe(false);
    expect(runCommand(s, { t: 'xformation', a: [['vex']] }).ok).toBe(false);
    expect(runCommand(s, { t: 'xformation', a: [['a', 'b', 'c', 'd', 'e', 'f']] }).ok).toBe(false);
  });
  it('fills itself with the strongest five until you choose, tanks in front', () => {
    const s = game(); strong(s);
    const f = X.formation(s);
    expect(f.filter(Boolean)).toHaveLength(5);
    expect(['gideon', 'soren']).toContain(f[0]);
  });
  it('heroes bring escorts of their own class from the Drydock', () => {
    const s = game(); hero(s, 'bram', 10);
    s.troops.ironclad = 0;
    const without = X.heroUnit(s, 'bram', 0)!;
    s.troops.ironclad = 500;
    const withEsc = X.heroUnit(s, 'bram', 0)!;
    expect(withEsc.escort).toEqual({ cls: 'ironclad', n: X.escortCap(10) });
    expect(withEsc.maxHp).toBeGreaterThan(without.maxHp);
  });
  it('an old save\'s 3-hero vanguard becomes the first three slots', () => {
    const s = game(); hero(s, 'mara');
    (s as unknown as { sublevel: unknown }).sublevel = { stage: 7, idleSince: T0, heroes: ['mara', 'rory'] };
    const back = deserialize(serialize(s))!;
    expect(back.sublevel.stage).toBe(7);
    expect(back.sublevel.heroes).toEqual(['mara', 'rory', '', '', '']);
    expect(back.sublevel.miles).toEqual({ free: [], pass: [] });
  });
});

describe('Idle Salvage Pod', () => {
  it('fills for 12 hours at most, then holds', () => {
    const s = game(); s.sublevel.stage = 20; s.sublevel.idleSince = T0;
    s.now = T0 + 6 * H;
    const half = X.salvage(s).loot.expManuals;
    s.now = T0 + SALVAGE_CAP_HOURS * H;
    const full = X.salvage(s);
    expect(full.full).toBe(true);
    expect(full.loot.expManuals).toBeCloseTo(half * 2, 5);
    s.now = T0 + 30 * H;
    expect(X.salvage(s).loot.expManuals).toBeCloseTo(full.loot.expManuals, 5);
  });
  it('claims Hero XP, Sortie Manuals, Blueprints and materials, then restarts', () => {
    const s = game(); s.sublevel.stage = 20; s.sublevel.idleSince = T0; s.now = T0 + 10 * H;
    const cm = s.combatManuals, ore = s.resources.obsidian;
    expect(runCommand(s, { t: 'xclaim' }).ok).toBe(true);
    expect(s.combatManuals).toBeGreaterThan(cm);
    expect(s.sublevel.manuals).toBeGreaterThan(0);
    expect(s.sublevel.blueprints).toBeGreaterThan(0);
    expect(s.resources.obsidian).toBeGreaterThan(ore);
    expect(X.salvage(s).minutes).toBe(0);
  });
  it('a new deepest stage keeps what the pod already salvaged', () => {
    const s = game(); strong(s);
    liveFight(s, 1);
    s.now += 3 * H;
    const before = X.salvage(s).loot.heroXp;
    liveFight(s, 2);
    expect(X.salvage(s).loot.heroXp).toBeCloseTo(before, 5);
    expect(X.salvage(s).minutes).toBeCloseTo(180, 3);
  });
  it('Fast Salvage: one free a day, then Crystals, then none', () => {
    const s = game(); s.sublevel.stage = 10; s.crystals = 10_000;
    expect(runCommand(s, { t: 'xfast' }).ok).toBe(true);
    expect(s.crystals).toBe(10_000);
    let spent = 0;
    for (const g of FAST_SALVAGE_CRYSTALS) { expect(runCommand(s, { t: 'xfast' }).ok).toBe(true); spent += g; }
    expect(s.crystals).toBe(10_000 - spent);
    expect(runCommand(s, { t: 'xfast' }).ok).toBe(false);
    s.now += 24 * H;
    const g = s.crystals;
    expect(runCommand(s, { t: 'xfast' }).ok).toBe(true);
    expect(s.crystals).toBe(g);
  });
});

describe('Depth Milestones, skills and the forge', () => {
  it('free track on clearing; the Deep-Sea Pass track needs the pass, including past milestones', () => {
    const s = game();
    expect(runCommand(s, { t: 'xmile', a: [10, 'free'] }).ok).toBe(false);
    s.sublevel.stage = 25;
    expect(X.unclaimedMilestones(s)).toBe(2);
    expect(runCommand(s, { t: 'xmile', a: [10, 'free'] }).ok).toBe(true);
    expect(runCommand(s, { t: 'xmile', a: [10, 'free'] }).ok).toBe(false);
    expect(runCommand(s, { t: 'xmile', a: [10, 'pass'] }).reason).toMatch(/Pass/);
    applyGrant(s, { type: 'depthPass' });
    const armory = s.armory.length;
    expect(runCommand(s, { t: 'xmile', a: [10, 'pass'] }).ok).toBe(true);
    expect(s.armory.length).toBe(armory + 1); // the Gear Chest
    expect(runCommand(s, { t: 'xmile', a: [15, 'free'] }).ok).toBe(false);
  });
  it('Sortie Skills level with Sortie Manuals and make the Ultimate stronger', () => {
    const s = game();
    const before = X.heroUnit(s, 'rory', 0)!.ult!.pct;
    expect(runCommand(s, { t: 'xskill', a: ['rory'] }).ok).toBe(false);
    s.sublevel.manuals = 5000;
    expect(runCommand(s, { t: 'xskill', a: ['rory'] }).ok).toBe(true);
    expect(X.skillLevel(s, 'rory')).toBe(2);
    expect(X.heroUnit(s, 'rory', 0)!.ult!.pct).toBeGreaterThan(before);
    for (let i = 0; i < 20; i++) runCommand(s, { t: 'xskill', a: ['rory'] });
    expect(X.skillLevel(s, 'rory')).toBe(10);
  });
  it('Gear Blueprints forge Armory pieces', () => {
    const s = game();
    expect(runCommand(s, { t: 'xforge', a: ['helm'] }).ok).toBe(false);
    s.sublevel.blueprints = 30;
    expect(runCommand(s, { t: 'xforge', a: ['helm'] }).ok).toBe(true);
    expect(s.armory.at(-1)).toMatchObject({ slot: 'helm', stars: 0 });
    expect(s.sublevel.blueprints).toBe(0);
  });
});

describe('copy', () => {
  it('never uses the banned words', async () => {
    const { readFileSync } = await import('node:fs');
    const { readdirSync, statSync } = await import('node:fs');
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
    const files = [...walk('src'), ...walk('server/src'), ...walk('public/legal'), 'index.html', 'public/liveops.json']
      .filter((f) => /\.(ts|html|json|css)$/.test(f));
    for (const f of files) {
      const t = readFileSync(f, 'utf8').toLowerCase();
      for (const w of BANNED) expect(t.includes(w), `${f}: banned word`).toBe(false);
      for (const w of BANNED_WORDS) expect(w.test(t), `${f}: banned word`).toBe(false);
    }
  });
});

describe('Sub-Level Push rename', () => {
  it('saves from before the rename keep their campaign progress', () => {
    const s = game();
    s.sublevel.stage = 37;
    const old = serialize(s).replace('"sublevel":', `"${rot13('rkcrqvgvba')}":`);
    const back = deserialize(old)!;
    expect(back.sublevel.stage).toBe(37);
  });
  it('depth strata: metres and pressure per stratum, gates every 5th and 10th node', async () => {
    const D = await import('../src/data/sublevel');
    expect(D.depthMeters(1)).toBe(250); expect(D.depthMeters(20)).toBe(980);
    expect(D.depthMeters(21)).toBe(1000); expect(D.depthMeters(40)).toBe(1800);
    expect(D.depthMeters(41)).toBe(1850); expect(D.depthMeters(80)).toBe(5500);
    expect(D.depthMeters(81)).toBe(5550); expect(D.depthMeters(100)).toBe(10900);
    expect(D.depthMeters(101)).toBeGreaterThan(10900);
    expect(D.pressureAtm(250)).toBe(26); expect(D.pressureAtm(980)).toBe(99); expect(D.pressureAtm(1000)).toBe(101); expect(D.pressureAtm(10900)).toBe(1091);
    expect(D.chapterName(3)).toBe('Midnight Drop'); expect(D.stratumLabel(7)).toBe('Stratum V');
    expect(D.gateName(5)).toBe('Pressure Bulkhead'); expect(D.gateName(10)).toBe('Leviathan Gate'); expect(D.gateName(3)).toBe('');
  });
});

describe('Guard-stage squad hint (early difficulty audit)', () => {
  it('shows before a guard when fewer than three heroes are fielded, and clears with three', async () => {
    const { newGame } = await import('../src/core/state');
    const X = await import('../src/core/sublevel');
    const s = newGame(1_700_000_000_000, 4);
    X.exp(s).stage = 4; // next is 1-5, the Kelp Shelf Bulkhead guard
    X.setFormation(s, X.autoFormation(s));
    expect(X.showSquadHint(s)).toBe(true);
    s.heroes.orin = { id: 'orin', stars: 1, step: 0, level: 1, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} };
    expect(X.squadGap(s).bench).toBe(1);
    X.setFormation(s, X.autoFormation(s));
    expect(X.showSquadHint(s)).toBe(false);
    X.exp(s).stage = 5; // next is a normal stage
    expect(X.showSquadHint(s)).toBe(false);
  });
});
