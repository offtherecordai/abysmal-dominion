import { describe, expect, it } from 'vitest';
import { HOUR, MIN, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import * as A from '../src/core/actions';
import * as Pf from '../src/core/profile';
import * as Wd from '../src/core/warden';
import { forcedTeleport } from '../src/core/breach';
import { veiled, veilName, veilCount, VEIL_TIERS, RECOVERY_VEIL_MIN } from '../src/core/veil';
import { MAP_SCALE, zoneAt, fromCoord, tilePos, toCoord } from '../src/core/mapgeo';
import { homeTile } from '../src/core/world';
import { magmaCoreLevel } from '../src/core/economy';
import { BADGE_FRAMES } from '../src/data/cosmetics';
import { DOME_SKINS } from '../src/data/dome';
import { ENFORCER_ACTIONS, ENFORCER_CRYSTAL_CAP, ENFORCER_RESOURCE_CAP, ENFORCER_VEILS, enforcerGrant } from '../src/core/enforcer';
import { SECRET_TAPS, checkDevKey, enforcerAvailable, lockOwner, secretTapCounter, secretTriggerEnabled, sha256Hex, unlockOwner } from '../src/utils/devEnforcer';
import { seaMapHtml } from '../src/ui/seamap';
import { enforcerModal, frameCards, nameFields, nameplateHtml, ownerButton, profileChips, wardenDomeCard } from '../src/ui/profile';
import { veilModal } from '../src/ui/veil';

const T0 = Date.UTC(2026, 0, 1);
const game = () => { const s = newGame(T0); advance(s, s.now); s.tutorial.done = true; s.troops = { ironclad: 400, rifleman: 400, sapper: 400, rally: 2 }; return s; };
const owner = () => { const s = game(); unlockOwner(s); return s; };
const run = (s: GameState, t: string, ...a: unknown[]) => runCommand(s, { t, a });
const logText = (s: GameState) => s.log.map((l) => l.text).join('\n');
const mapOpts = { selectedTile: null, homeColor: '#19d3ff', ownerColor: () => undefined, ownerTag: () => '[BRT]' };
const forms = { forms: { rename: '', domeName: '', devKey: '' } };
const WARM = /#(f59e0b|fbbf24|facc15|f97316|ef4444|dc2626|22c55e|16a34a|84cc16|eab308|fb923c)/i;

describe('Commander & Dome customization', () => {
  it('renames the commander and the dome, 3 to 18 clean characters', () => {
    const s = game();
    expect(s.domeName).toBe('Home Dome');
    expect(run(s, 'domename', 'Nautilus Reach').ok).toBe(true);
    expect(run(s, 'rename', 'Captain Vex').ok).toBe(true);
    expect(s.domeName).toBe('Nautilus Reach'); expect(s.commander).toBe('Captain Vex');
    for (const bad of ['ab', 'x'.repeat(19), '<b>hi</b>', '']) { expect(run(s, 'domename', bad).ok, bad).toBe(false); expect(run(s, 'rename', bad).ok, bad).toBe(false); }
    expect(s.domeName).toBe('Nautilus Reach');
    expect(run(s, 'domename', 'A'.repeat(18)).ok).toBe(true);
    // No Covenant joined: no tag, and no empty brackets on the nameplate.
    expect(Pf.playerTag(s)).toBe('');
    expect(Pf.domeLabel(s)).toBe('A'.repeat(18));
    s.covenant = { ...s.covenant, id: 'brt', tag: 'BRT' } as typeof s.covenant;
    expect(Pf.domeLabel(s)).toBe(`[BRT] ${'A'.repeat(18)}`);
  });

  it('shows the saved name and frame on the map pin, the profile, the Ghost Veil menu and survives a save', () => {
    const s = game();
    run(s, 'domename', 'Nautilus Reach'); run(s, 'badgeequip', 'cobalt');
    const map = seaMapHtml(s, mapOpts);
    expect(map).toContain('Nautilus Reach'); expect(map).toContain('np-cobalt'); expect(map).not.toMatch(/sea-tag[^>]*>(<b>[^<]*<\/b>)?Home Dome/);
    for (const html of [nameplateHtml(s), frameCards(s) + nameFields(s, forms), veilModal(s, { displayPrice: () => '', listOffers: () => [] } as never)]) {
      expect(html).toContain('Nautilus Reach'); expect(html).toContain('np-cobalt'); expect(html).not.toContain('undefined');
    }
    const back = deserialize(serialize(s))!;
    expect(back.domeName).toBe('Nautilus Reach'); expect(back.badges.equipped).toBe('cobalt');
  });

  it('gates frames: starter, Magma Core level, Crystals, and the Enforcer exclusive', () => {
    const s = game();
    expect(run(s, 'badgeequip', 'steel').ok).toBe(true);
    expect(run(s, 'badgeequip', 'cyan').ok).toBe(false);
    expect(run(s, 'badgeequip', 'warden').ok).toBe(false); expect(run(s, 'badgeunlock', 'warden').ok).toBe(false);
    s.crystals = 100; expect(run(s, 'badgeunlock', 'violet').ok).toBe(false);
    s.crystals = 1200; expect(run(s, 'badgeunlock', 'violet').ok).toBe(true); expect(s.crystals).toBe(0);
    expect(run(s, 'badgeequip', 'violet').ok).toBe(true); expect(Pf.equippedBadge(s).id).toBe('violet');
    // the exclusive frame is not even listed until it is owned
    expect(frameCards(s)).not.toContain('Warden Crest');
  });

  it('sells the new dome skins for Crystals and draws the equipped one on the map', () => {
    const s = game();
    for (const id of ['abyssal_citadel', 'leviathan_bastion', 'void_spire', 'warden_aegis']) expect(DOME_SKINS.some((k) => k.id === id), id).toBe(true);
    s.crystals = 0; expect(run(s, 'skinunlock', 'void_spire').ok).toBe(false);
    expect(run(s, 'skinunlock', 'warden_aegis').ok).toBe(false);
    s.crystals = 2500; expect(run(s, 'skinunlock', 'void_spire').ok).toBe(true);
    expect(run(s, 'equipskin', 'void_spire').ok).toBe(true);
    const map = seaMapHtml(s, mapOpts);
    // The equipped skin's painting stands on the map as your Home Dome, with its animated overlay over it.
    expect(map).toContain('skin-void_spire'); expect(map).toContain('skins/void_spire.webp'); expect(map).toContain('data-skfx="void_spire"');
    // A skin without a painting (the Enforcer-only Warden Aegis) still wears the tinted dome and its ornament.
    s.skins.owned.push('warden_aegis'); expect(run(s, 'equipskin', 'warden_aegis').ok).toBe(true);
    expect(seaMapHtml(s, mapOpts)).toContain('sk-aegis');
  });

  it('keeps every frame and new skin inside the cool palette', () => {
    for (const b of BADGE_FRAMES) expect([b.edge, ...b.fill, b.ink, b.tag, b.glow].join(' '), b.id).not.toMatch(WARM);
    for (const k of DOME_SKINS.filter((x) => x.map)) expect(k.map!.glow, k.id).not.toMatch(WARM);
  });
});

describe('Owner / Enforcer tools', () => {
  it('refuses every grant to an ordinary player', () => {
    const s = game(); advance(s, s.now + MIN);
    const snap = () => JSON.stringify([s.resources, s.crystals, s.badges, s.skins, s.enforcer, s.warden.domes.length, s.veils]), before = snap();
    for (const a of ENFORCER_ACTIONS) { const r = run(s, 'enforcer', a); expect(r.ok, a).toBe(false); expect(r.reason).toBe('Owner tools are locked'); }
    expect(snap()).toBe(before);
    expect(run(s, 'enforcer', 'nonsense').ok).toBe(false);
    expect(enforcerAvailable(s, false)).toBe(false);
    expect(ownerButton(s).includes('Enforcer tools')).toBe(enforcerAvailable(s));
  });

  it('grants cosmetics, capped resources, Ghost Veils and a maxed dome to the owner', () => {
    const s = owner();
    expect(enforcerGrant(s, 'cosmetics').ok).toBe(true);
    for (const b of BADGE_FRAMES) expect(Pf.badgeOwned(s, b.id), b.id).toBe(true);
    // Every skin except The Creator's Citadel, which owner tools can never grant (tests/creator.test.ts).
    for (const k of DOME_SKINS.filter((x) => x.source !== 'creator')) expect(s.skins.owned, k.id).toContain(k.id);
    expect(s.skins.owned).not.toContain('creators_citadel');
    expect(run(s, 'badgeequip', 'warden').ok).toBe(true); expect(run(s, 'equipskin', 'warden_aegis').ok).toBe(true);
    enforcerGrant(s, 'resources'); enforcerGrant(s, 'resources');
    for (const v of Object.values(s.resources)) expect(v).toBe(ENFORCER_RESOURCE_CAP);
    expect(s.crystals).toBe(ENFORCER_CRYSTAL_CAP);
    enforcerGrant(s, 'veils');
    for (const t of VEIL_TIERS) expect(veilCount(s, t), t).toBeGreaterThanOrEqual(ENFORCER_VEILS);
    enforcerGrant(s, 'core');
    expect(magmaCoreLevel(s)).toBe(30); expect(s.breach.until).toBeLessThanOrEqual(s.now); expect(s.thermal.integrity).toBe(100);
    expect(enforcerModal(s, 'abc-123')).not.toContain('undefined');
  });

  it('Overdrive multiplies fleet stats and switches off again', () => {
    const s = owner(), base = A.armyMods(s, []);
    enforcerGrant(s, 'overdrive');
    const od = A.armyMods(s, []);
    expect(od.attackPct - base.attackPct).toBe(A.OVERDRIVE_PCT); expect(od.hpPct - base.hpPct).toBe(A.OVERDRIVE_PCT);
    enforcerGrant(s, 'overdrive');
    expect(A.armyMods(s, []).attackPct).toBe(base.attackPct);
    enforcerGrant(s, 'overdrive'); lockOwner(s);
    expect(A.overdriveOn(s)).toBe(false);
  });

  it('spawns and clears test domes near the player', () => {
    const s = owner(), n = s.warden.domes.length;
    enforcerGrant(s, 'small'); enforcerGrant(s, 'bully');
    const tests = s.warden.domes.filter((d) => d.test);
    expect(tests.map((d) => d.role).sort()).toEqual(['bully', 'small']);
    const h = tilePos(homeTile(s.world));
    for (const d of tests) { const p = Wd.domePos(d); expect(Math.hypot(p.x - h.x, p.y - h.y)).toBeLessThan(1300 * MAP_SCALE); expect(['outer', 'mid']).toContain(zoneAt(p.x, p.y)); }
    expect(Wd.isBullying(tests.find((d) => d.role === 'bully')!.power, tests.find((d) => d.role === 'small')!.power)).toBe(true);
    enforcerGrant(s, 'clear');
    expect(s.warden.domes.length).toBe(n);
  });

  it('checks the owner key against its hash only, and counts seven taps', async () => {
    const hash = await sha256Hex('trench-owner-key');
    expect(secretTriggerEnabled(hash)).toBe(true); expect(secretTriggerEnabled('')).toBe(false);
    expect(await checkDevKey('trench-owner-key', hash)).toBe(true);
    expect(await checkDevKey(' trench-owner-key ', hash)).toBe(true);
    expect(await checkDevKey('trench-owner-kez', hash)).toBe(false);
    expect(await checkDevKey('', hash)).toBe(false);
    expect(await checkDevKey('anything', '')).toBe(false);
    const tap = secretTapCounter();
    for (let i = 0; i < SECRET_TAPS - 1; i++) expect(tap(1000 + i * 100)).toBe(false);
    expect(tap(2000)).toBe(true);
    // slow taps never add up
    const slow = secretTapCounter();
    for (let i = 0; i < 20; i++) expect(slow(i * 2000)).toBe(false);
  });
});

describe('Anti-bully rules and Picket Fleets', () => {
  it('cuts loot hard beyond a 2.5x power gap', () => {
    expect(Wd.lootScale(2500, 1000)).toBe(1);
    expect(Wd.lootScale(5000, 1000)).toBeCloseTo(0.25, 5);
    expect(Wd.lootScale(1_000_000, 1000)).toBe(Wd.LOOT_FLOOR);
    expect(Wd.lootScale(1000, 5000)).toBe(1);
    expect(Wd.isBullying(2501, 1000)).toBe(true); expect(Wd.isBullying(2500, 1000)).toBe(false);
  });

  it('flags a repeat bully an Abyssal Predator, on the pin and the profile, until the strikes age out', () => {
    const s = game();
    Wd.recordStrike(s); Wd.recordStrike(s);
    expect(Wd.isPredator(s)).toBe(false);
    Wd.recordStrike(s);
    expect(Wd.isPredator(s)).toBe(true);
    expect(seaMapHtml(s, mapOpts)).toContain('sea-pred'); expect(profileChips(s)).toContain(Wd.PREDATOR_TITLE);
    s.now += Wd.PREDATOR_WINDOW + MIN;
    expect(Wd.isPredator(s)).toBe(false);
    Wd.noteRogue(s, 'Karn'); expect(Wd.isRogue(s, 'Karn')).toBe(false); Wd.noteRogue(s, 'Karn'); expect(Wd.isRogue(s, 'Karn')).toBe(true);
  });

  it('keeps small allied domes on the map for every commander', () => {
    const s = game(); advance(s, s.now + MIN);
    const small = s.warden.domes.filter((d) => d.role === 'small');
    expect(small.length).toBe(2);
    const map = seaMapHtml(s, mapOpts);
    for (const d of small) expect(map).toContain(`wd:${d.id}`);
    expect(wardenDomeCard(s, { march: { ...s.troops }, marchHeroes: [] } as never, small[0])).toContain('Dispatch Picket Fleet');
  });

  it('a Picket Fleet meets the bully first and holds the dome', () => {
    const s = owner(); enforcerGrant(s, 'overdrive');
    const v = Wd.spawnDome(s, 'small', true)!, b = Wd.spawnDome(s, 'bully', true)!;
    b.power = 3000; b.nextRaidAt = s.now + 3 * HOUR;
    expect(run(s, 'guard', v.id, { ironclad: 60, rifleman: 60, sapper: 40, rally: 0 }, []).ok).toBe(true);
    expect(run(s, 'guard', b.id, { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 }, []).ok).toBe(false);
    advance(s, s.now + 2 * HOUR);
    expect(Wd.guardOn(s, v.id)).toBeTruthy();
    expect(seaMapHtml(s, mapOpts)).toContain('sea-guard');
    advance(s, s.now + 90 * MIN);
    expect(logText(s)).toContain('intercepted'); expect(v.hull).toBe(100); expect(s.warden.honor).toBeGreaterThanOrEqual(1); expect(b.strikes).toBe(0);
    // the watch ends and the fleet comes home
    advance(s, s.now + 12 * HOUR);
    expect(s.marches.some((m) => m.guard)).toBe(false);
  });

  it('an unguarded small dome is raided to 0% hull, force-teleported to the Outer Shelf and left alone for the grace period', () => {
    const s = owner();
    const v = Wd.spawnDome(s, 'small', true)!, b = Wd.spawnDome(s, 'bully', true)!;
    const from = { X: v.X, Y: v.Y };
    advance(s, s.now + 20 * MIN);
    expect(Wd.domeIsPredator(b)).toBe(true);
    expect(v.X !== from.X || v.Y !== from.Y).toBe(true);
    const p = fromCoord(v.X, v.Y); expect(zoneAt(p.x, p.y)).toBe('outer');
    expect(v.safeUntil).toBeGreaterThan(s.now);
    const strikes = b.strikes;
    advance(s, s.now + 60 * MIN);
    expect(b.strikes).toBe(strikes); // nobody raids during the grace period
    expect(seaMapHtml(s, mapOpts)).toContain('flagged');
  });

  it('a strike that wins drives the predator off the shelf', () => {
    const s = owner(); enforcerGrant(s, 'overdrive');
    const b = Wd.spawnDome(s, 'bully', true)!; b.power = 2000; b.nextRaidAt = s.now + 24 * HOUR;
    expect(run(s, 'strike', b.id, { ironclad: 60, rifleman: 60, sapper: 40, rally: 0 }, []).ok).toBe(true);
    advance(s, s.now + 3 * HOUR);
    expect(Wd.domeById(s, b.id)).toBeUndefined();
  });

  it("the player's own forced teleport lands on the Outer Shelf under a Recovery Ghost Veil", () => {
    const s = game(); s.pvp.veilUntil = s.now; s.pvp.veilKind = null;
    const at = forcedTeleport(s);
    expect(at).toBeTruthy();
    const h = tilePos(homeTile(s.world)), c = toCoord(h.x, h.y);
    expect([c.X, c.Y]).toEqual([at!.X, at!.Y]); expect(zoneAt(h.x, h.y)).toBe('outer');
    expect(veiled(s)).toBe(true); expect(veilName(s.pvp.veilKind)).toBe('Recovery Ghost Veil');
    expect(s.pvp.veilUntil - s.now).toBe(RECOVERY_VEIL_MIN * MIN);
  });
});
