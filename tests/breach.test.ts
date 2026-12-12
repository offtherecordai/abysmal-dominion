import { describe, expect, it } from 'vitest';
import { MIN, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import * as P from '../src/core/pvp';
import { landingCheck } from '../src/core/citadel';
import { CENTER, R_CORE, R_DEAD, centerDist, inDeadZone, tilePos, toCoord } from '../src/core/mapgeo';
import { homeTile } from '../src/core/world';
import { launchRealRaid, resolveRealRaid } from '../src/core/realpvp';
import { EMERGENCY_VEIL_MIN, VEIL_BOUNCE, veiled } from '../src/core/veil';
import {
  BREACH_BURN_MIN, BREACH_DRAIN_PER_MIN, BREACH_REBUILT_HULL, EXTINGUISH_CRYSTALS_PER_MIN, EXTINGUISH_MIN_CRYSTALS, FORCED_TELEPORT_RINGS, RING_NAME,
  breachAt, breachLeft, burnRate, extinguish, extinguishCost, forcedTeleport, hullFailsIn, hullPct, igniteBreach, lostTrail, repairHull, repairQuote, repairRate,
  ringAt, thermalBreachActive, tileBreach,
} from '../src/core/breach';
import { breachChip, breachHomeCard, breachModal, breachNoticeModal, burnClock, hullLevel } from '../src/ui/breach';
import { seaMapHtml } from '../src/ui/seamap';
import { alertRail, type UiState } from '../src/ui/views';

const T0 = Date.UTC(2026, 0, 1);
/** A settled commander with the Newcomer Ghost Veil run out, a warm dome (no cold drain) and a small garrison. */
const game = (seed?: number) => {
  const s = newGame(T0, seed); advance(s, s.now);
  s.pvp.veilUntil = s.now; s.pvp.veilKind = null;
  s.pvp.nextIncomingAt = s.now + 1000 * 24 * 60 * MIN; // no raid of its own while the test runs
  s.plots.p_exchanger = { ...s.plots.p_exchanger, level: 30 }; // heat far above demand: only the breach moves the hull
  return s;
};
const HORDE = { ironclad: 5000, rifleman: 5000, sapper: 5000, rally: 0 };
/** An overwhelming simulated raid lands right now. */
const loseDefense = (s: GameState, attacker = 'Vexa Korr') => {
  s.pvp.incoming = { attacker, pact: 'ABY', squad: { ...HORDE }, tier: 5, arriveAt: s.now };
  P.processPvp(s);
};
const logText = (s: GameState) => s.log.map((l) => l.text).join('\n');
const coordOf = (s: GameState) => { const p = tilePos(homeTile(s.world)); return toCoord(p.x, p.y); };

describe('Thermal Breach: ignition', () => {
  it('a new dome has a sound hull and no breach', () => {
    const s = game();
    expect(thermalBreachActive(s)).toBe(false);
    expect(hullPct(s)).toBe(100);
    expect(s.breach).toEqual({ startedAt: 0, until: 0, attacker: '', movedAt: 0, notice: null });
    expect(extinguishCost(s)).toBe(0);
    expect(hullFailsIn(s)).toBeNull();
  });

  it('losing a Dome Siege defense with no Ghost Veil up lights a 30-minute burn', () => {
    const s = game();
    loseDefense(s);
    expect(thermalBreachActive(s)).toBe(true);
    expect(breachLeft(s)).toBe(BREACH_BURN_MIN * MIN);
    expect(BREACH_BURN_MIN).toBe(30);
    expect(s.breach.attacker).toBe('Vexa Korr');
    expect(logText(s)).toContain('THERMAL BREACH: Vexa Korr cracked the hull');
    // The Emergency Ghost Veil still goes up afterwards, exactly as before.
    expect(veiled(s)).toBe(true);
    expect(s.pvp.veilKind).toBe('emergency');
    expect(s.pvp.veilUntil).toBe(s.now + EMERGENCY_VEIL_MIN * MIN);
  });

  it('a Ghost Veil bounces the raid, so there is no breach', () => {
    const s = game();
    s.pvp.veilUntil = s.now + 60 * MIN; s.pvp.veilKind = '2h';
    loseDefense(s);
    expect(logText(s)).toContain(VEIL_BOUNCE);
    expect(thermalBreachActive(s)).toBe(false);
    expect(igniteBreach(s, 'Anyone')).toBe(false);
    expect(thermalBreachActive(s)).toBe(false);
  });

  it('a defense that holds does not breach the hull', () => {
    const s = game();
    s.troops = { ironclad: 9000, rifleman: 9000, sapper: 9000, rally: 0 };
    s.pvp.incoming = { attacker: 'Weakling', pact: 'ABY', squad: { ironclad: 5, rifleman: 5, sapper: 5, rally: 0 }, tier: 1, arriveAt: s.now };
    P.processPvp(s);
    expect(logText(s)).toContain('repelled');
    expect(thermalBreachActive(s)).toBe(false);
  });

  it('a second lost defense restarts the 30 minutes', () => {
    const s = game();
    loseDefense(s);
    advance(s, s.now + 20 * MIN);
    expect(Math.round(breachLeft(s) / MIN)).toBe(10);
    s.pvp.veilUntil = s.now; s.pvp.veilKind = null;
    loseDefense(s, 'Second Wave');
    expect(breachLeft(s)).toBe(BREACH_BURN_MIN * MIN);
    expect(s.breach.attacker).toBe('Second Wave');
    expect(logText(s)).toContain('Thermal Breach reignited by Second Wave');
  });
});

describe('Thermal Breach: the burn', () => {
  it('drains the hull at 2.5 points a minute and holds regeneration', () => {
    const s = game();
    loseDefense(s);
    expect(burnRate(s)).toBe(BREACH_DRAIN_PER_MIN);
    advance(s, s.now + 10 * MIN);
    expect(s.thermal.integrity).toBeCloseTo(100 - 10 * BREACH_DRAIN_PER_MIN, 5);
    expect(thermalBreachActive(s)).toBe(true);
    expect(hullFailsIn(s)).toBeNull(); // 75 left with 20 minutes to burn: it will hold
  });

  it('burns out after 30 minutes: a sound hull survives one breach, with 25% left', () => {
    const s = game();
    loseDefense(s);
    const events = advance(s, s.now + BREACH_BURN_MIN * MIN);
    expect(events).toBeGreaterThan(0);
    expect(thermalBreachActive(s)).toBe(false);
    expect(s.thermal.integrity).toBeCloseTo(25, 5);
    expect(s.breach.notice).toBeNull();
    expect(logText(s)).toContain('The Thermal Breach burned out: hull integrity 25%');
    // Once it is out, the hull regenerates again.
    advance(s, s.now + 60 * MIN);
    expect(s.thermal.integrity).toBeCloseTo(37, 5);
  });

  it('is exact across a long offline catch-up', () => {
    const s = game();
    loseDefense(s);
    s.pvp.nextIncomingAt = s.now + 1000 * 24 * 60 * MIN; // and no second raid while it heals
    advance(s, s.now + 6 * 60 * MIN); // 30 minutes of burn, then 5.5 hours of regeneration at 12 an hour
    expect(thermalBreachActive(s)).toBe(false);
    expect(s.thermal.integrity).toBeCloseTo(25 + 5.5 * 12, 4);
  });

  it('Dome Integrity research slows the burn, by no more than half', () => {
    const s = game();
    s.research.cathodic_coating = 0;
    const base = burnRate(s);
    for (const id of Object.keys(s.research)) s.research[id] = 30;
    expect(burnRate(s)).toBeLessThan(base);
    expect(burnRate(s)).toBeGreaterThanOrEqual(base / 2);
  });

  it('warns when the hull will not last the burn', () => {
    const s = game();
    s.thermal.integrity = 40;
    loseDefense(s);
    expect(hullFailsIn(s)).toBeCloseTo(40 / BREACH_DRAIN_PER_MIN, 5); // 16 minutes
  });
});

describe('Thermal Breach: Extinguish and Repair', () => {
  it('Extinguish costs Crystals by the minutes left and puts the breach out at once', () => {
    const s = game();
    expect(extinguish(s)).toMatchObject({ ok: false });
    loseDefense(s);
    expect(extinguishCost(s)).toBe(BREACH_BURN_MIN * EXTINGUISH_CRYSTALS_PER_MIN);
    advance(s, s.now + 12 * MIN + 30_000);
    expect(extinguishCost(s)).toBe(18 * EXTINGUISH_CRYSTALS_PER_MIN); // 17.5 minutes left, rounded up
    const hull = s.thermal.integrity, crystals = s.crystals;
    s.crystals = 5;
    expect(runCommand(s, { t: 'extinguish' })).toMatchObject({ ok: false, reason: 'Extinguishing costs 72 Crystals' });
    expect(thermalBreachActive(s)).toBe(true);
    s.crystals = crystals;
    expect(runCommand(s, { t: 'extinguish' })).toMatchObject({ ok: true });
    expect(s.crystals).toBe(crystals - 72);
    expect(thermalBreachActive(s)).toBe(false);
    expect(s.thermal.integrity).toBe(hull);
    expect(logText(s)).toContain('Thermal Breach extinguished');
    // Nothing is left to burn out later, and nothing teleports.
    advance(s, s.now + 60 * MIN);
    expect(s.breach.notice).toBeNull();
    expect(logText(s)).not.toContain('burned out');
  });

  it('never charges less than the floor', () => {
    const s = game();
    loseDefense(s);
    advance(s, s.now + 29 * MIN + 30_000);
    expect(extinguishCost(s)).toBe(EXTINGUISH_MIN_CRYSTALS);
  });

  it('Repair restores the hull for Abyssal Ore and Hydrothermal Gas, while it burns or after', () => {
    const s = game();
    expect(runCommand(s, { t: 'repairhull' })).toMatchObject({ ok: false, reason: 'The hull is already at full integrity' });
    loseDefense(s);
    advance(s, s.now + 10 * MIN);
    s.resources.obsidian = 50_000; s.resources.ventgas = 50_000;
    const rate = repairRate(s), q = repairQuote(s);
    expect(q.missing).toBeCloseTo(25, 5);
    expect(q.points).toBe(q.missing);
    expect(q.cost).toEqual({ obsidian: Math.ceil(q.missing * rate.obsidian), ventgas: Math.ceil(q.missing * rate.ventgas) });
    expect(runCommand(s, { t: 'repairhull' })).toMatchObject({ ok: true });
    expect(s.thermal.integrity).toBe(100);
    expect(s.resources.obsidian).toBeCloseTo(50_000 - q.cost.obsidian!, 5);
    expect(s.resources.ventgas).toBeCloseTo(50_000 - q.cost.ventgas!, 5);
    // Repairing does not put the breach out: it keeps draining.
    expect(thermalBreachActive(s)).toBe(true);
    advance(s, s.now + 4 * MIN);
    expect(s.thermal.integrity).toBeCloseTo(90, 5);
  });

  it('patches what the stores can pay for, in whole points, and refuses when they cannot pay for one', () => {
    const s = game();
    s.thermal.integrity = 30;
    const rate = repairRate(s);
    s.resources.obsidian = rate.obsidian * 10.5; s.resources.ventgas = 1_000_000;
    const q = repairQuote(s);
    expect(q.points).toBe(10);
    expect(q.cost.obsidian).toBe(rate.obsidian * 10);
    expect(repairHull(s)).toMatchObject({ ok: true });
    expect(s.thermal.integrity).toBe(40);
    expect(s.resources.obsidian).toBeGreaterThanOrEqual(0);
    s.resources.obsidian = rate.obsidian * 0.5;
    expect(repairHull(s)).toMatchObject({ ok: false });
    expect(s.thermal.integrity).toBe(40);
  });
});

describe('Thermal Breach: forced teleport', () => {
  it('names the rings from the Citadel outward', () => {
    expect(RING_NAME.slice(1)).toEqual(['Dead Zone', 'Abysmal Core', 'Mid-Trench', 'Outer Shelf']);
    expect([...FORCED_TELEPORT_RINGS]).toEqual([3, 4]);
    expect(ringAt(CENTER, CENTER)).toBe(1);
    expect(ringAt(CENTER + R_DEAD + 5, CENTER)).toBe(2);
    expect(ringAt(CENTER + R_CORE + 5, CENTER)).toBe(3);
    expect(ringAt(20, 20)).toBe(4);
  });

  it('when the hull reaches 0 the breach clears and the dome jumps to open water on Ring 3 or 4', () => {
    const s = game();
    s.thermal.integrity = 10; // gives out after 4 minutes of burn
    loseDefense(s);
    const from = coordOf(s);
    advance(s, s.now + 3 * MIN);
    expect(s.breach.notice).toBeNull();
    expect(thermalBreachActive(s)).toBe(true);
    const events = advance(s, s.now + 2 * MIN);
    expect(events).toBeGreaterThan(0);
    expect(thermalBreachActive(s)).toBe(false);
    const to = coordOf(s), p = tilePos(homeTile(s.world));
    expect(to).not.toEqual(from);
    expect(inDeadZone(p.x, p.y)).toBe(false);
    expect(centerDist(p.x, p.y)).toBeGreaterThanOrEqual(R_CORE);
    expect([3, 4]).toContain(ringAt(p.x, p.y));
    // The system notice carries both coordinates and waits to be acknowledged.
    expect(s.breach.notice).toMatchObject({ from, to });
    expect(s.breach.notice!.place).toBe(`Ring ${ringAt(p.x, p.y)} · ${RING_NAME[ringAt(p.x, p.y)]}`);
    expect(logText(s)).toContain(`force-teleported from (${from.X}, ${from.Y}) to (${to.X}, ${to.Y})`);
    expect(Math.round(s.thermal.integrity)).toBe(BREACH_REBUILT_HULL);
    // Nothing else happens once the breach is cleared.
    advance(s, s.now + 60 * MIN);
    expect(coordOf(s)).toEqual(to);
    expect(runCommand(s, { t: 'breachack' })).toMatchObject({ ok: true });
    expect(s.breach.notice).toBeNull();
  });

  it('always lands on open water in the outer rings, whatever the seed', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = game(seed * 7919);
      const to = forcedTeleport(s)!;
      expect(to).not.toBeNull();
      const p = tilePos(homeTile(s.world));
      expect(toCoord(p.x, p.y)).toEqual(to);
      expect(FORCED_TELEPORT_RINGS).toContain(ringAt(p.x, p.y));
      // Clear of every other dome, outpost, node and monster: the only objection left is that the dome now stands there.
      expect(landingCheck(s, to.X, to.Y)).toEqual({ ok: false, reason: 'Your dome already stands here' });
    }
  });

  it('clears the marches sailing on the old coordinate, and keeps your own fleets', () => {
    const s = game();
    s.pvp.incoming = { attacker: 'Pursuer', pact: 'ABY', squad: { ...HORDE }, tier: 5, arriveAt: s.now + 10 * MIN };
    s.pvp.realIncoming = [{ raidId: 'r1', attackerId: 'x', attackerName: 'Real One', troops: 300, arriveAt: s.now + 5 * MIN }];
    s.marches.push({ id: 'm1', targetName: 'Somewhere', target: { type: 'node', id: 'none' }, squad: { ironclad: 5, rifleman: 0, sapper: 0, rally: 0 }, heroId: null, departAt: s.now, arriveAt: s.now + 60 * MIN, returnAt: s.now + 120 * MIN, resolved: true });
    forcedTeleport(s);
    expect(s.pvp.incoming).toBeNull();
    expect(s.pvp.realIncoming).toEqual([]);
    expect(s.breach.movedAt).toBe(s.now);
    expect(s.marches).toHaveLength(1);
    expect(logText(s)).toContain('2 hostile fleets lost your trail');
  });

  it("a real commander's raid that sailed before the teleport finds empty water", () => {
    const att = game(11), def = game(22);
    att.troops = { ironclad: 300, rifleman: 300, sapper: 300, rally: 0 };
    def.troops = { ironclad: 5, rifleman: 5, sapper: 5, rally: 0 };
    def.resources.obsidian = 50_000;
    launchRealRaid(att, 'a', 'Vex', def, 'b', 'Moor', { ironclad: 100, rifleman: 100, sapper: 100, rally: 0 }, null, 'raid_x');
    const m = att.marches[0];
    def.now = att.now = m.departAt + 60_000;
    forcedTeleport(def);
    expect(lostTrail(def, m.departAt)).toBe(true);
    att.now = def.now = m.arriveAt;
    const out = resolveRealRaid(att, 'Vex', def, 'Moor', m);
    expect(out).toMatchObject({ attackerWon: false, bounced: true });
    expect(def.resources.obsidian).toBe(50_000);
    expect(m.squad).toEqual({ ironclad: 100, rifleman: 100, sapper: 100, rally: 0 });
    expect(logText(att)).toContain('found empty water');
    // A raid launched after the move is an ordinary raid again.
    def.pvp.veilUntil = 0; def.pvp.veilKind = null;
    launchRealRaid(att, 'a', 'Vex', def, 'b', 'Moor', { ironclad: 100, rifleman: 100, sapper: 100, rally: 0 }, null, 'raid_y');
    const m2 = att.marches[1];
    expect(lostTrail(def, m2.departAt)).toBe(false);
    att.now = def.now = m2.arriveAt;
    const out2 = resolveRealRaid(att, 'Vex', def, 'Moor', m2);
    expect(out2.bounced).toBe(false);
    expect(out2.attackerWon).toBe(true);
    // The real raid got through with no veil up, so the defender's hull is breached.
    expect(thermalBreachActive(def)).toBe(true);
    expect(def.breach.attacker).toBe('Vex');
  });

  it('a hull already at 0 gives out as soon as the breach is lit', () => {
    const s = game();
    s.thermal.integrity = 0;
    loseDefense(s);
    expect(thermalBreachActive(s)).toBe(true);
    advance(s, s.now);
    expect(s.breach.notice).not.toBeNull();
    expect(thermalBreachActive(s)).toBe(false);
  });
});

describe('Thermal Breach: saves', () => {
  it('survives a save round-trip, and older saves get a sound record', () => {
    const s = game();
    loseDefense(s);
    advance(s, s.now + 5 * MIN);
    const back = deserialize(serialize(s))!;
    expect(back.breach).toEqual(s.breach);
    expect(thermalBreachActive(back)).toBe(true);
    const old = JSON.parse(serialize(s)) as Record<string, unknown>;
    delete old.breach;
    const migrated = deserialize(JSON.stringify(old))!;
    expect(migrated.breach).toEqual({ startedAt: 0, until: 0, attacker: '', movedAt: 0, notice: null });
    expect(thermalBreachActive(migrated)).toBe(false);
    expect(() => advance(migrated, migrated.now + 10 * MIN)).not.toThrow();
  });
});

describe('Thermal Breach: on screen', () => {
  const opts = { selectedTile: null, homeColor: '#00b4ff', ownerColor: () => undefined, ownerTag: () => '[BRT]' };
  const homeObj = (s: GameState) => /<button class="sea-obj home[^"]*"[^>]*>/.exec(seaMapHtml(s, opts))![0];
  const ui = { tab: 'map', dev: false, timeScale: 1 } as unknown as UiState;

  it('finds the burning dome by its grid coordinate', () => {
    const s = game(), c = coordOf(s);
    expect(breachAt(s, c.X, c.Y)).toBeNull();
    expect(tileBreach(s, homeTile(s.world))).toBeNull();
    loseDefense(s);
    expect(breachAt(s, c.X, c.Y)).toMatchObject({ until: s.breach.until, attacker: 'Vexa Korr', hull: 100 });
    expect(breachAt(s, c.X + 1, c.Y)).toBeNull();
  });

  it('swaps the Home Dome for its Thermal-Breach state on the map, stacked beneath its neighbours', () => {
    const s = game();
    expect(homeObj(s)).toContain('data-act="seltile"');
    expect(homeObj(s)).not.toContain('burning');
    loseDefense(s);
    const html = seaMapHtml(s, opts), obj = homeObj(s);
    expect(obj).toContain(' burning');
    expect(obj).toContain('data-act="breach"');
    expect(obj).toMatch(/z-index:1[;"]/);
    expect(obj).toContain('Thermal Breach');
    expect(html).toContain('class="sea-burn"');
    expect(html).toContain('pin-burn');
    // The Emergency Ghost Veil keeps its countdown plate, but the breach art replaces its hex dome.
    expect(html).toContain('class="sea-veil"');
    advance(s, s.now + BREACH_BURN_MIN * MIN);
    expect(homeObj(s)).not.toContain('burning');
    expect(homeObj(s)).toContain('data-act="seltile"');
  });

  it('shows the status screen with a live hull gauge, the burn timer, Extinguish and Repair', () => {
    const s = game();
    s.thermal.integrity = 41;
    loseDefense(s);
    const html = breachModal(s);
    expect(html).toContain('class="bulkhead tbm on"');
    expect(html).toContain('Thermal Breach Status');
    expect(html).toContain('Base Hull Integrity');
    expect(html).toContain('>41%<');
    expect(html).toContain('>30:00<');
    expect(html).toContain('data-act="extinguish"');
    expect(html).toContain('data-act="repairhull"');
    expect(html).toContain('Hull fails in 16:24');
    expect(html).not.toMatch(/undefined|NaN/);
    // After the burn it is the repair screen.
    extinguish(s);
    const sealed = breachModal(s);
    expect(sealed).toContain('Sealed');
    expect(sealed).toMatch(/data-act="extinguish"[^>]*disabled/);
    expect(sealed).not.toMatch(/undefined|NaN/);
    s.thermal.integrity = 100;
    expect(breachModal(s)).toMatch(/data-act="repairhull"[^>]*disabled/);
  });

  it('puts a chip on the alert rail while it burns, and a card in the dome popup', () => {
    const s = game();
    expect(breachChip(s)).toBe('');
    expect(breachHomeCard(s)).toBe('');
    loseDefense(s);
    expect(breachChip(s)).toContain('data-act="breach"');
    expect(alertRail(s, ui)).toContain('tb-chip');
    expect(breachHomeCard(s)).toContain('Thermal Breach Status');
    expect(alertRail(s, { ...ui, tab: 'store' } as UiState)).not.toContain('tb-chip');
  });

  it('writes the forced-teleport notice with both coordinates', () => {
    const s = game();
    expect(breachNoticeModal(s)).toBe('');
    const from = coordOf(s), to = forcedTeleport(s)!;
    const html = breachNoticeModal(s);
    expect(html).toContain('class="bulkhead tbn"');
    expect(html).toContain('System notice');
    expect(html).toContain(`(${from.X}, ${from.Y})`);
    expect(html).toContain(`(${to.X}, ${to.Y})`);
    expect(html).toMatch(/Ring [34] · (Mid-Trench|Outer Shelf)/);
    expect(html).not.toMatch(/undefined|NaN/);
  });

  it('formats the burn clock and the gauge bands', () => {
    expect(burnClock(30 * MIN)).toBe('30:00');
    expect(burnClock(61_000)).toBe('01:01');
    expect(burnClock(-5)).toBe('00:00');
    expect([hullLevel(100), hullLevel(70), hullLevel(69), hullLevel(35), hullLevel(34), hullLevel(0)]).toEqual(['ok', 'ok', 'warn', 'warn', 'low', 'low']);
  });
});
