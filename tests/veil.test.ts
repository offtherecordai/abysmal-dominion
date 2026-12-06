import { describe, expect, it } from 'vitest';
import { DAY, HOUR, MIN, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { applyGrant } from '../src/core/grants';
import * as A from '../src/core/actions';
import * as P from '../src/core/pvp';
import { FIRST_BATTLE_AFTER, citadelTile } from '../src/core/citadel';
import { tilePos, toCoord } from '../src/core/mapgeo';
import { canAttackTile, homeTile } from '../src/core/world';
import { SEA_MONSTERS } from '../src/data/content';
import { CATALOG, SKU_BY_ID } from '../src/monetization/catalog';
import { StoreService } from '../src/monetization/store';
import { grantValue } from '../src/monetization/valuation';
import {
  EMERGENCY_VEIL_MIN, RIVAL_VEIL_WINDOW, VEILS, VEIL_BOUNCE, VEIL_CONFIRM, VEIL_COOLDOWN_MIN, VEIL_OVERWRITE, VEIL_TIERS, VEIL_WARNING,
  emergencyVeil, grantVeil, hostileTile, isVeilTier, rivalVeilUntil, shatterVeil, tierForHours, tileVeil, useVeil, veilAt, veilClock, veilCooldown, veilCount, veilName,
  veilSpan, veiled, veilsOwned, type VeilTier,
} from '../src/core/veil';
import { grantLabel } from '../src/ui/views';

const T0 = Date.UTC(2026, 0, 1);
const squad = { ironclad: 30, rifleman: 30, sapper: 30, rally: 0 };
/** A commander with a fleet in port; `advance` settles the world (spawns, intel) at the start time. */
const game = () => { const s = newGame(T0); advance(s, s.now); s.troops = { ironclad: 300, rifleman: 300, sapper: 300, rally: 2 }; return s; };
/** The same commander with the Newcomer Ghost Veil already run out. */
const exposed = () => { const s = game(); s.pvp.veilUntil = s.now; s.pvp.veilKind = null; return s; };
const openTarget = (s: GameState) => P.pvpTargets(s).find((t) => !t.veiled)!;
const lastLog = (s: GameState) => s.log.map((l) => l.text).join('\n');

describe('Ghost Veil catalog', () => {
  it('has six duration tiers, each with a name, a duration badge and a store pack', () => {
    expect([...VEIL_TIERS]).toEqual(['2h', '8h', '24h', '3d', '7d', '30d']);
    const ms: Record<VeilTier, number> = { '2h': 2 * HOUR, '8h': 8 * HOUR, '24h': 24 * HOUR, '3d': 3 * DAY, '7d': 7 * DAY, '30d': 30 * DAY };
    for (const t of VEIL_TIERS) {
      const d = VEILS[t];
      expect(d.ms).toBe(ms[t]);
      expect(d.name).toMatch(/Ghost Veil$/);
      expect(d.badge).toBe(t.toUpperCase());
      const sku = SKU_BY_ID[d.sku];
      expect(sku, d.sku).toBeTruthy();
      expect(sku.category).toBe('veils');
      expect(sku.badge).toBe(d.badge);
      expect(sku.grants).toContainEqual({ type: 'veil', tier: t, amount: 1 });
    }
    expect(SKU_BY_ID.veil_7d.name).toBe('Weekly Fortress Pack');
    expect(SKU_BY_ID.veil_30d.name).toBe('Monthly Sovereign Pack');
    expect(VEILS['7d'].pack).toBe('Weekly Fortress Pack');
    expect(VEILS['30d'].pack).toBe('Monthly Sovereign Pack');
  });
  it('never says "Shield" or "Peace" and never labels anything "undefined"', () => {
    for (const sku of CATALOG) {
      const text = [sku.name, sku.description, sku.badge ?? '', ...sku.grants.map(grantLabel)].join(' | ');
      expect(text, sku.sku).not.toMatch(/shield|peace/i);
      expect(text, sku.sku).not.toMatch(/undefined|NaN|\[object/);
    }
    for (const t of VEIL_TIERS) expect(grantLabel({ type: 'veil', tier: t, amount: 2 })).toMatch(/Ghost Veil/);
    expect(grantLabel({ type: 'shield', hours: 24 })).toBe(grantLabel({ type: 'veil', tier: '24h', amount: 1 }));
    for (const k of [...VEIL_TIERS, 'newcomer', 'emergency', null, undefined] as const) expect(veilName(k)).toMatch(/Ghost Veil/);
    expect(VEIL_BOUNCE).toBe('Target Dome Protected by Ghost Veil');
    expect(VEIL_WARNING).toBe('Launching a recon probe or attack against another Commander will shatter your active Ghost Veil and trigger a 15-minute cooldown. Shatter Ghost Veil and proceed?');
  });
  it('longer veils are worth more, and legacy hour-based protection maps onto a tier', () => {
    const worth = VEIL_TIERS.map((t) => grantValue({ type: 'veil', tier: t, amount: 1 }));
    expect([...worth].sort((a, b) => a - b)).toEqual(worth);
    expect(worth[0]).toBeGreaterThan(0);
    expect(tierForHours(1)).toBe('2h'); expect(tierForHours(8)).toBe('8h'); expect(tierForHours(24)).toBe('24h');
    expect(tierForHours(72)).toBe('3d'); expect(tierForHours(200)).toBe('7d'); expect(tierForHours(9999)).toBe('30d');
    expect(isVeilTier('7d')).toBe(true); expect(isVeilTier('12h')).toBe(false); expect(isVeilTier(7)).toBe(false);
  });
  it('counts down as HH:MM:SS inside a day and DDd HHh beyond it', () => {
    expect(veilClock(2 * HOUR)).toBe('02:00:00');
    expect(veilClock(DAY - 1000)).toBe('23:59:59');
    expect(veilClock(90 * 1000)).toBe('00:01:30');
    expect(veilClock(DAY)).toBe('01d 00h');
    expect(veilClock(7 * DAY - HOUR)).toBe('06d 23h');
    expect(veilClock(30 * DAY)).toBe('30d 00h');
    expect(veilClock(-5)).toBe('00:00:00');
    expect(veilSpan(8 * HOUR)).toBe('8 hours'); expect(veilSpan(24 * HOUR)).toBe('24 hours'); expect(veilSpan(7 * DAY)).toBe('7 days');
  });
});

describe('Ghost Veil inventory', () => {
  it('store packs and grants land in the inventory, not on the dome', async () => {
    const s = exposed(); s.crystals = 10_000;
    expect(veilsOwned(s)).toBe(1); // every commander starts with one 8-Hour Ghost Veil
    const store = new StoreService();
    for (const t of VEIL_TIERS) {
      const before = veilCount(s, t);
      expect((await store.purchase(s, VEILS[t].sku)).ok, t).toBe(true);
      expect(veilCount(s, t)).toBe(before + 1);
    }
    expect(veiled(s)).toBe(false);
    applyGrant(s, { type: 'veil', tier: '3d', amount: 2 });
    expect(veilCount(s, '3d')).toBe(3);
    applyGrant(s, { type: 'shield', hours: 24 }); // mail and offers written before the Ghost Veil
    expect(veilCount(s, '24h')).toBe(2);
    grantVeil(s, 'bogus' as VeilTier, 5);
    expect(Object.keys(s.veils).sort()).toEqual([...VEIL_TIERS].sort());
  });
  it('raising a veil spends one item and hides the dome for exactly its duration', () => {
    const s = exposed();
    expect(runCommand(s, { t: 'veiluse', a: ['8h'] }).ok).toBe(true);
    expect(veiled(s)).toBe(true);
    expect(s.pvp.veilKind).toBe('8h');
    expect(s.pvp.veilUntil).toBe(s.now + 8 * HOUR);
    expect(veilCount(s, '8h')).toBe(0);
    expect(lastLog(s)).toContain('8-Hour Ghost Veil raised');
    expect(runCommand(s, { t: 'veiluse', a: ['8h', true] })).toMatchObject({ ok: false, reason: 'No 8-Hour Ghost Veil in your inventory' });
    expect(runCommand(s, { t: 'veiluse', a: ['12h'] }).ok).toBe(false);
  });
  it('a new veil over an active one must be confirmed, and overwrites the timer instead of adding to it', () => {
    const s = exposed(); grantVeil(s, '24h'); grantVeil(s, '2h');
    expect(useVeil(s, '24h').ok).toBe(true);
    const until = s.pvp.veilUntil;
    expect(useVeil(s, '2h')).toEqual({ ok: false, reason: VEIL_OVERWRITE });
    expect(s.pvp.veilUntil).toBe(until);
    expect(veilCount(s, '2h')).toBe(1);
    s.now += HOUR;
    expect(runCommand(s, { t: 'veiluse', a: ['2h', true] }).ok).toBe(true);
    expect(s.pvp.veilUntil).toBe(s.now + 2 * HOUR);
    expect(s.pvp.veilKind).toBe('2h');
    expect(veilCount(s, '2h')).toBe(0);
    expect(lastLog(s)).toContain('timer overwritten');
  });
  it('the Newcomer Ghost Veil can be overwritten the same way', () => {
    const s = game();
    expect(s.pvp.veilKind).toBe('newcomer');
    expect(useVeil(s, '8h')).toEqual({ ok: false, reason: VEIL_OVERWRITE });
    expect(useVeil(s, '8h', true).ok).toBe(true);
    expect(s.pvp.veilUntil).toBe(s.now + 8 * HOUR);
  });
  it('the veil fades on its own and says so once', () => {
    const s = exposed();
    useVeil(s, '8h');
    advance(s, s.now + 8 * HOUR + MIN);
    expect(veiled(s)).toBe(false);
    expect(s.pvp.veilKind).toBeNull();
    advance(s, s.now + HOUR);
    expect(s.log.filter((l) => /Ghost Veil has faded/.test(l.text))).toHaveLength(1);
    expect(veilCooldown(s)).toBe(0); // running out is not a shatter
  });
});

describe('Ghost Veil: outgoing lock (PvE-only state)', () => {
  it('scouting another commander needs the go-ahead, then shatters the veil and starts a 15-minute cooldown', () => {
    const s = game(), t = openTarget(s), rations = s.resources.rations;
    expect(runCommand(s, { t: 'scout', a: [t.id] })).toMatchObject({ ok: false, reason: VEIL_CONFIRM });
    expect(veiled(s)).toBe(true);
    expect(s.resources.rations).toBe(rations);
    expect(P.isScouted(s, t.id)).toBe(false);
    expect(runCommand(s, { t: 'scout', a: [t.id, true] }).ok).toBe(true);
    expect(veiled(s)).toBe(false);
    expect(s.pvp.veilKind).toBeNull();
    expect(veilCooldown(s)).toBe(VEIL_COOLDOWN_MIN * MIN);
    expect(VEIL_COOLDOWN_MIN).toBe(15);
    expect(lastLog(s)).toContain('Ghost Veil shattered');
  });
  it('raiding another commander needs the go-ahead too', () => {
    const s = game(), t = openTarget(s);
    expect(runCommand(s, { t: 'raid', a: [t.id, squad, ''] })).toMatchObject({ ok: false, reason: VEIL_CONFIRM });
    expect(s.marches).toHaveLength(0);
    expect(s.troops.ironclad).toBe(300);
    expect(veiled(s)).toBe(true);
    expect(runCommand(s, { t: 'raid', a: [t.id, squad, '', true] }).ok).toBe(true);
    expect(s.marches).toHaveLength(1);
    expect(veiled(s)).toBe(false);
  });
  it('the prompt only comes up for an action that would otherwise go ahead', () => {
    const s = game(), t = openTarget(s);
    const tooMany = runCommand(s, { t: 'raid', a: [t.id, { ironclad: 9999, rifleman: 0, sapper: 0, rally: 0 }, ''] });
    expect(tooMany.ok).toBe(false);
    expect(tooMany.ok ? '' : tooMany.reason).not.toBe(VEIL_CONFIRM);
    s.resources.rations = 0;
    const broke = runCommand(s, { t: 'scout', a: [t.id] });
    expect(broke.ok ? '' : broke.reason).not.toBe(VEIL_CONFIRM);
    expect(veiled(s)).toBe(true);
  });
  it('no veil can be raised during the cooldown, and one can as soon as it ends', () => {
    const s = game(); grantVeil(s, '2h');
    expect(shatterVeil(s)).toBe(true);
    expect(shatterVeil(s)).toBe(false); // nothing left to shatter
    const r = useVeil(s, '2h');
    expect(r.ok ? '' : r.reason).toMatch(/recharging: ready in 00:15:00/);
    expect(veilCount(s, '2h')).toBe(1);
    s.now += VEIL_COOLDOWN_MIN * MIN - 1000;
    expect(useVeil(s, '2h').ok).toBe(false);
    s.now += 1000;
    expect(useVeil(s, '2h').ok).toBe(true);
    expect(veiled(s)).toBe(true);
  });
  it('marching on The Sunken Citadel shatters the veil', () => {
    const s = game();
    advance(s, s.createdAt - (s.createdAt % HOUR) + FIRST_BATTLE_AFTER + MIN); // the Battle Of The Abyss is open
    runCommand(s, { t: 'covjoin', a: ['hdv'] });
    s.troops = { ironclad: 300, rifleman: 300, sapper: 300, rally: 2 }; s.charge = 120;
    grantVeil(s, '24h'); expect(useVeil(s, '24h', true).ok).toBe(true);
    const cit = citadelTile(s)!;
    expect(hostileTile(cit)).toBe(true);
    const charge = s.charge;
    expect(runCommand(s, { t: 'march', a: ['tile', cit.id, squad, []] })).toMatchObject({ ok: false, reason: VEIL_CONFIRM });
    expect(s.charge).toBe(charge);
    expect(s.marches).toHaveLength(0);
    expect(veiled(s)).toBe(true);
    expect(runCommand(s, { t: 'march', a: ['tile', cit.id, squad, [], true] }).ok).toBe(true);
    expect(veiled(s)).toBe(false);
    expect(veilCooldown(s)).toBe(VEIL_COOLDOWN_MIN * MIN);
  });
  it('hunting monsters, answering Stranded Pod beacons, gathering and Covenant Hunts all keep the veil up', () => {
    const s = game();
    s.plots.p_subdock = { ...s.plots.p_subdock, building: 'subdock', level: 30 }; // enough march queues to send every kind of PvE fleet at once
    const until = s.pvp.veilUntil;
    // A wild trench monster.
    const prey = SEA_MONSTERS.find((m) => !m.rally && A.sendMarch(s, { type: 'monster', id: m.id }, { ironclad: 5, rifleman: 5, sapper: 5, rally: 0 }, []).ok);
    expect(prey, 'a monster to hunt').toBeTruthy();
    // A resource node.
    expect(runCommand(s, { t: 'gather', a: [s.gather.nodes[0].id, { ironclad: 0, rifleman: 0, sapper: 20, rally: 0 }, []] })).toEqual({ ok: true });
    // A Stranded Pod (distress beacon) or salvage contact on the Sonar Radar.
    const pod = () => s.intel.contacts.find((c) => (c.kind === 'rescue' || c.kind === 'salvage') && c.status === 'new');
    for (let i = 0; i < 40 && !pod(); i++) { s.intel.beacons = 1; runCommand(s, { t: 'intelrefresh' }); }
    expect(pod(), 'a Stranded Pod contact').toBeTruthy();
    expect(runCommand(s, { t: 'inteldispatch', a: [pod()!.id, { ironclad: 5, rifleman: 0, sapper: 0, rally: 0 }, ''] }).ok).toBe(true);
    // A Covenant Hunt: a Trench Kraken rally.
    runCommand(s, { t: 'covjoin', a: ['hdv'] });
    const kraken = SEA_MONSTERS.find((m) => m.rally)!;
    expect(runCommand(s, { t: 'march', a: ['monster', kraken.id, { ironclad: 50, rifleman: 50, sapper: 50, rally: 1 }, []] }).ok).toBe(true);
    // A neutral vent or ruin, if one is in reach, is PvE as well.
    const open = s.world.tiles.find((t) => (t.kind === 'vent' || t.kind === 'ruin') && canAttackTile(s.world, t).ok);
    if (open) { expect(hostileTile(open)).toBe(false); s.charge = 120; expect(A.sendMarch(s, { type: 'tile', id: open.id }, { ironclad: 10, rifleman: 10, sapper: 10, rally: 0 }, []).ok).toBe(true); }
    expect(veiled(s)).toBe(true);
    expect(s.pvp.veilUntil).toBe(until);
    expect(veilCooldown(s)).toBe(0);
    advance(s, s.now + HOUR);
    expect(veiled(s)).toBe(true);
  });
});

describe('Ghost Veil: incoming lock', () => {
  it('nobody is sent against a veiled dome', () => {
    const s = exposed(); grantVeil(s, '24h'); useVeil(s, '24h');
    s.pvp.nextIncomingAt = s.now + 5 * MIN;
    advance(s, s.now + 23 * HOUR);
    expect(s.pvp.incoming).toBeNull();
    expect(s.pvp.history.filter((h) => h.dir === 'in')).toHaveLength(0);
  });
  it('a hostile fleet already en route bounces harmlessly with the log entry', () => {
    const s = exposed();
    s.troops = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
    s.pvp.nextIncomingAt = s.now + 20 * MIN;
    advance(s, s.now + 6 * MIN);
    const inc = s.pvp.incoming!;
    expect(inc).toBeTruthy();
    expect(useVeil(s, '8h').ok).toBe(true);
    const res = { ...s.resources };
    advance(s, inc.arriveAt + 1000);
    expect(s.pvp.incoming).toBeNull();
    expect(s.pvp.history[0]).toMatchObject({ dir: 'in', name: inc.attacker, veil: true, loot: {} });
    expect(lastLog(s)).toContain(`${VEIL_BOUNCE}: ${inc.attacker}'s fleet bounced harmlessly off your veil.`);
    for (const r of ['obsidian', 'ventgas', 'orichalcum'] as const) expect(s.resources[r]).toBeGreaterThanOrEqual(res[r]);
    expect(s.pvp.veilKind).toBe('8h'); // no battle, so no Emergency Ghost Veil replaced it
  });
  it('your own raid bounces when the target raises a veil while the fleet is sailing', () => {
    // Targets raise veils in 8-hour windows: find one that is open now and veiled in the next window.
    const s = exposed(); let done = false;
    for (let w = 1; w < 400 && !done; w++) {
      const edge = (Math.floor(T0 / (8 * HOUR)) + w) * 8 * HOUR;
      s.now = edge - 20 * 1000;
      const before = P.pvpTargets(s).filter((t) => !t.veiled).map((t) => t.id);
      s.now = edge + 1000;
      const t = P.pvpTargets(s).find((x) => x.veiled && before.includes(x.id));
      s.now = edge - 20 * 1000;
      if (!t) continue;
      expect(P.launchRaid(s, t.id, squad, null).ok).toBe(true);
      const m = s.marches[0];
      expect(m.arriveAt).toBeGreaterThan(edge);
      advance(s, m.arriveAt + 1000);
      expect(s.pvp.history[0]).toMatchObject({ dir: 'out', won: false, veil: true });
      expect(lastLog(s)).toContain(VEIL_BOUNCE);
      expect(s.reports.filter((r) => r.kind === 'raid')).toHaveLength(0);
      advance(s, m.returnAt + 1000);
      expect(s.troops).toMatchObject({ ironclad: 300, rifleman: 300, sapper: 300 }); // home without a scratch
      done = true;
    }
    expect(done).toBe(true);
  });
  it('a lost defense raises a 30-minute Emergency Ghost Veil unless a longer one is up', () => {
    const s = exposed();
    emergencyVeil(s);
    expect(s.pvp.veilUntil).toBe(s.now + EMERGENCY_VEIL_MIN * MIN);
    expect(veilName(s.pvp.veilKind)).toBe('Emergency Ghost Veil');
    grantVeil(s, '3d'); useVeil(s, '3d', true);
    emergencyVeil(s);
    expect(s.pvp.veilKind).toBe('3d');
  });
});

describe('Ghost Veil on the 300 × 300 map', () => {
  it('veilAt finds the veil over the dome on a grid coordinate', () => {
    const s = game();
    const p = tilePos(homeTile(s.world)), c = toCoord(p.x, p.y);
    expect(veilAt(s, c.X, c.Y)).toMatchObject({ yours: true, kind: 'newcomer', until: s.pvp.veilUntil, tile: { kind: 'home' } });
    expect(veilAt(s, (c.X + 7) % 300, c.Y)).toBeNull();
    s.pvp.veilUntil = s.now; s.pvp.veilKind = null;
    expect(veilAt(s, c.X, c.Y)).toBeNull();
    expect(tileVeil(s, homeTile(s.world))).toBeNull();
  });
  it('rival strongholds raise veils of their own, and a march on one bounces', () => {
    const s = exposed(); s.charge = 120;
    const rivals = s.world.tiles.filter((t) => t.kind === 'rival');
    expect(rivals.length).toBeGreaterThan(0);
    let seen = 0, open = 0;
    for (let w = 0; w < 60; w++) {
      s.now = (Math.floor(T0 / RIVAL_VEIL_WINDOW) + w) * RIVAL_VEIL_WINDOW + MIN;
      for (const t of rivals) {
        const v = tileVeil(s, t);
        if (!v) { open++; expect(rivalVeilUntil(s, t.id)).toBe(0); continue; }
        seen++;
        expect(v).toMatchObject({ yours: false, until: rivalVeilUntil(s, t.id) });
        expect(v.until - s.now).toBeLessThanOrEqual(RIVAL_VEIL_WINDOW);
        const q = tilePos(t), c = toCoord(q.x, q.y);
        expect(veilAt(s, c.X, c.Y)?.tile.id).toBe(t.id);
        expect(A.sendMarch(s, { type: 'tile', id: t.id }, squad, [])).toEqual({ ok: false, reason: VEIL_BOUNCE });
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(seen); // roughly a third of the time
    expect(s.marches).toHaveLength(0);
  });
});

describe('Ghost Veil saves', () => {
  it('round-trips the timer, the cooldown and the inventory', () => {
    const s = game(); grantVeil(s, '30d', 2); useVeil(s, '8h', true); shatterVeil(s);
    const back = deserialize(serialize(s))!;
    expect(back.pvp).toMatchObject({ veilUntil: s.pvp.veilUntil, veilKind: null, veilCooldownUntil: s.pvp.veilCooldownUntil });
    expect(back.veils).toEqual(s.veils);
  });
  it('older saves turn their bought protection and newcomer grace into one Ghost Veil timer', () => {
    const s = game();
    const old = JSON.parse(serialize(s)) as Record<string, unknown> & { pvp: Record<string, unknown> };
    delete old.veils; delete old.pvp.veilUntil; delete old.pvp.veilKind; delete old.pvp.veilCooldownUntil;
    old.pvp.shieldUntil = s.now + 5 * HOUR; old.pvp.peaceUntil = s.now + 2 * DAY;
    const a = deserialize(JSON.stringify(old))!;
    expect(a.pvp.veilUntil).toBe(s.now + 2 * DAY);
    expect(a.pvp.veilKind).toBe('newcomer');
    expect(a.pvp.veilCooldownUntil).toBe(0);
    expect(a.pvp).not.toHaveProperty('shieldUntil');
    expect(a.pvp).not.toHaveProperty('peaceUntil');
    expect(Object.keys(a.veils).sort()).toEqual([...VEIL_TIERS].sort());
    expect(veiled(a)).toBe(true);

    old.pvp.shieldUntil = s.now + 3 * DAY; old.pvp.peaceUntil = s.now - DAY;
    const b = deserialize(JSON.stringify(old))!;
    expect(b.pvp.veilUntil).toBe(s.now + 3 * DAY);
    expect(veilName(b.pvp.veilKind)).toBe('Ghost Veil');

    old.pvp.shieldUntil = 0; old.pvp.peaceUntil = s.now - DAY;
    const c = deserialize(JSON.stringify(old))!;
    expect(veiled(c)).toBe(false);
    expect(c.pvp.veilKind).toBeNull();
  });
});
