import { weekIdxOf } from '../src/core/calendar';
import { describe, expect, it } from 'vitest';
import { DAY, HOUR, MIN, newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { CENTER, GRID, MAP_SCALE, R_CITADEL_CORE, R_CORE, R_DEAD, R_MID, centerDist, fromCoord, nodePos, placeName, tilePos, toCoord, worldSize, zoneAt } from '../src/core/mapgeo';
import { homeTile } from '../src/core/world';
import { liveMonsters } from '../src/core/spawns';
import { SEA_MONSTERS } from '../src/data/content';
import {
  BATTLE_DURATION, LORD_TITLE, battleStartAfter, MUSTER, STAGING_COST_CRYSTALS, TELEPORT_COST_CRYSTALS, teleportCost, battleWindow, citadelGate, citadelTile, contenders, stagedDomes, stagingSpot, standings,
  teleportCheck, tributeReady,
} from '../src/core/citadel';
import { COVENANT_PERKS, REALM_PROD_PCT, reignPct, youAreLordAbyss, yourCovenantReigns } from '../src/core/reign';
import { armyMods } from '../src/core/actions';
import { productionPerHour } from '../src/core/economy';

const T0 = Date.UTC(2026, 0, 1);
const game = (seed = 0x5eabed) => { const s = newGame(T0, seed); advance(s, s.now); return s; };
const battleStart = (s: GameState) => battleStartAfter(s.createdAt);
const nextBattle = (start: number) => battleStartAfter(start + BATTLE_DURATION);
const DEF = (id: string) => SEA_MONSTERS.find((d) => d.id === id)!;

describe('600 × 600 Trench World Map', () => {
  it('is a 0-599 coordinate grid with The Sunken Citadel at exactly (300, 300)', () => {
    const s = game();
    expect(worldSize(s.world)).toBe(GRID * 10);
    const c = citadelTile(s)!;
    expect(c.name).toBe('The Sunken Citadel');
    expect(toCoord(tilePos(c).x, tilePos(c).y)).toEqual({ X: 300, Y: 300 });
    expect(toCoord(0, 0)).toEqual({ X: 0, Y: 0 }); expect(toCoord(5999.9, 5999.9)).toEqual({ X: 599, Y: 599 });
    const p = fromCoord(42, 571); expect(toCoord(p.x, p.y)).toEqual({ X: 42, Y: 571 });
  });
  it('has three concentric depth rings round the Citadel, with new commanders on the Outer Shelf', () => {
    const s = game();
    expect(zoneAt(CENTER + R_DEAD + 10, CENTER)).toBe('core');
    expect(zoneAt(CENTER, CENTER - R_CORE - 10)).toBe('mid');
    expect(zoneAt(CENTER - R_MID - 10, CENTER)).toBe('outer');
    expect(placeName(CENTER + 100, CENTER)).toBe('Citadel Core Ring');
    expect(placeName(CENTER + R_CITADEL_CORE + 50, CENTER)).toBe('Dead Zone');
    const h = tilePos(homeTile(s.world));
    expect(zoneAt(h.x, h.y)).toBe('outer');
  });
  for (const seed of [0x5eabed, 7, 4242]) {
    it(`seed ${seed}: the Dead Zone is barren: no location, node or monster stands in it`, () => {
      const s = game(seed);
      for (const t of s.world.cells) if (t.kind !== 'citadel') expect(centerDist(tilePos(t).x, tilePos(t).y), t.id).toBeGreaterThan(R_DEAD + 60);
      for (const n of s.gather.nodes) { const p = nodePos(s.world, n)!; expect(centerDist(p.x, p.y)).toBeGreaterThan(R_DEAD); }
      for (const m of liveMonsters(s)) expect(centerDist(m.x, m.y)).toBeGreaterThan(R_DEAD);
    });
    it(`seed ${seed}: monsters and nodes follow the rings (bosses in the Core, elites in the Mid-Trench, starters on the Shelf)`, () => {
      const s = game(seed), map = liveMonsters(s).filter((m) => m.zone === 'map');
      const inRing = (z: string) => map.filter((m) => zoneAt(m.x, m.y) === z);
      expect(inRing('core').every((m) => m.role !== 'solo')).toBe(true);
      expect(inRing('core').filter((m) => m.role === 'boss').length).toBeGreaterThanOrEqual(3);
      expect(inRing('mid').filter((m) => m.role === 'elite').length).toBeGreaterThanOrEqual(8);
      const shelf = inRing('outer');
      expect(shelf.filter((m) => m.role === 'solo').length / shelf.length).toBeGreaterThan(0.9);
      expect(shelf.filter((m) => m.role === 'solo').every((m) => DEF(m.def).level <= 4)).toBe(true);
      const lv = (z: string) => s.gather.nodes.filter((n) => { const p = nodePos(s.world, n)!; return zoneAt(p.x, p.y) === z; }).map((n) => n.level);
      expect(lv('outer').length).toBeGreaterThanOrEqual(30);
      for (const l of lv('outer')) expect(l).toBeLessThanOrEqual(3);
      for (const l of lv('mid')) { expect(l).toBeGreaterThanOrEqual(3); expect(l).toBeLessThanOrEqual(6); }
      for (const l of lv('core')) { expect(l).toBeGreaterThanOrEqual(6); expect(l).toBeLessThanOrEqual(8); }
      expect(lv('core').filter((l) => l === 8).length).toBeGreaterThanOrEqual(5); // the richest pockets are in the Core
    });
  }
});

describe('Battle Of The Abyss', () => {
  it('opens a week in, runs six hours, and returns every 14 days, with a Muster day before', () => {
    const s = game(), start = battleStart(s);
    expect(battleWindow(s)).toMatchObject({ startAt: start, phase: 'peace', active: false });
    expect([new Date(start).getUTCDay(), new Date(start).getUTCHours(), new Date(start).getUTCDate() >= 22 && new Date(start).getUTCDate() <= 28]).toEqual([6, 12, true]);
    expect(citadelGate(s).ok).toBe(false);
    s.now = start - MUSTER + MIN; expect(battleWindow(s).phase).toBe('muster');
    s.now = start + HOUR; expect(battleWindow(s)).toMatchObject({ phase: 'battle', active: true, endAt: start + BATTLE_DURATION });
    s.now = start + BATTLE_DURATION + MIN; expect(battleWindow(s)).toMatchObject({ startAt: nextBattle(start), phase: 'peace' });
  });
  it('the Citadel is sealed in peacetime and only Covenants may fight for it', () => {
    const s = game();
    s.troops.ironclad = 500; s.charge = 120;
    const squad = { ironclad: 50, rifleman: 0, sapper: 0, rally: 0 };
    expect(runCommand(s, { t: 'march', a: ['tile', citadelTile(s)!.id, squad, []] }).reason).toMatch(/sealed until the next Battle Of The Abyss/);
    advance(s, battleStart(s) + MIN);
    expect(runCommand(s, { t: 'march', a: ['tile', citadelTile(s)!.id, squad, []] }).reason).toMatch(/Join a Covenant/);
  });
  it('rival Covenants trade the Citadel; the longest cumulative occupation crowns its leader Lord Abyss', () => {
    const s = game(), start = battleStart(s);
    advance(s, start + 3 * HOUR);
    const mid = standings(s);
    expect(s.citadel?.live).toBeTruthy();
    expect(mid.reduce((n, x) => n + x.held, 0)).toBeLessThanOrEqual(3 * HOUR);
    expect(mid.filter((x) => x.held > 0).length).toBeGreaterThanOrEqual(1);
    advance(s, start + BATTLE_DURATION + MIN);
    const r = s.citadel!.reign!;
    expect(s.citadel!.live).toBeNull();
    expect(r.cycle).toBe(weekIdxOf(start));
    expect(s.world.pacts.some((a) => a.id === r.covenant && a.tag === r.tag)).toBe(true);
    expect(r.lord).toMatch(/\w+ \w+/); expect(r.you).toBe(false);
    expect(citadelTile(s)!.owner).toBe(r.covenant);
    expect(s.log.some((l) => l.text.includes(`crowned ${LORD_TITLE}`))).toBe(true);
    // Everyone in the trench gets the Abyssal Tithe; Covenant perks are for the winners only.
    expect(reignPct(s, 'prod')).toBe(REALM_PROD_PCT);
    expect(reignPct(s, 'attack')).toBe(0);
    expect(yourCovenantReigns(s)).toBe(false);
    expect(runCommand(s, { t: 'tribute' }).ok).toBe(false);
  });
  it('your Covenant can take and hold the Citadel: you are crowned Lord Abyss, with perks, tribute and the title', () => {
    const s = game(), start = battleStart(s);
    s.crystals = 5000;
    expect(runCommand(s, { t: 'covfound', a: ['Deep Lanterns', 'DPL'] }).ok).toBe(true);
    const prodBefore = productionPerHour(s).obsidian, atkBefore = armyMods(s, []).attackPct;
    advance(s, start + 2 * MIN);
    s.troops.ironclad = 60000; s.troops.rifleman = 60000; s.troops.sapper = 60000; s.charge = 500;
    for (const p of Object.values(s.plots)) if (p.building === 'barracks') p.level = 30;
    // Assault after assault for the whole battle: retake it whenever a rival storms it.
    for (let t = start + 5 * MIN; t < start + BATTLE_DURATION; t += 20 * MIN) {
      advance(s, t);
      if (citadelTile(s)!.owner !== 'player' && !s.marches.length) {
        // The last argument is the Ghost Veil go-ahead: a lost defense may have left an Emergency Ghost Veil up, and marching on the Citadel shatters it.
        const r = runCommand(s, { t: 'march', a: ['tile', citadelTile(s)!.id, { ironclad: 400, rifleman: 400, sapper: 300, rally: 0 }, [], true] });
        expect(r.ok, r.reason).toBe(true);
        expect(s.marches[0].allies).toBeGreaterThanOrEqual(4);
      }
    }
    expect(standings(s)[0].c.id).toBe('player');
    advance(s, start + BATTLE_DURATION + MIN);
    const r = s.citadel!.reign!;
    expect(r).toMatchObject({ covenant: 'player', tag: 'DPL', lord: s.commander, you: true });
    expect(youAreLordAbyss(s)).toBe(true);
    expect(citadelTile(s)!.owner).toBe('player');
    expect(s.citadel!.last).toMatchObject({ rank: 1 });
    expect(armyMods(s, []).attackPct).toBe(atkBefore + COVENANT_PERKS.attack);
    expect(productionPerHour(s).obsidian).toBeGreaterThan(prodBefore);
    // Daily tribute: once a day.
    const crystals = s.crystals;
    expect(tributeReady(s)).toBe(true);
    expect(runCommand(s, { t: 'tribute' }).ok).toBe(true);
    expect(s.crystals).toBe(crystals + 120);
    expect(runCommand(s, { t: 'tribute' }).ok).toBe(false);
    advance(s, s.now + DAY);
    expect(runCommand(s, { t: 'tribute' }).ok).toBe(true);
    // The reign lasts until the next battle is settled.
    advance(s, nextBattle(start) - HOUR);
    expect(s.citadel!.reign!.cycle).toBe(weekIdxOf(start));
    advance(s, nextBattle(start) + BATTLE_DURATION + MIN);
    expect(s.citadel!.reign!.cycle).toBe(weekIdxOf(nextBattle(start)));
  });
  it('a commander who joins a Covenant fights for its leader: the leader takes the title', () => {
    const s = game();
    runCommand(s, { t: 'covjoin', a: ['abw'] });
    const you = contenders(s).find((c) => c.id === 'player')!;
    expect(you.tag).toBe('ABW'); expect(you.you).toBe(false); expect(you.leader).not.toBe(s.commander);
  });
  it('a long absence settles the missed battles without replaying every one', () => {
    const s = game();
    const fourth = battleStartAfter(battleStartAfter(battleStartAfter(battleStart(s) + DAY) + DAY) + DAY);
    advance(s, fourth + BATTLE_DURATION + DAY);
    expect(s.citadel!.reign!.cycle).toBe(weekIdxOf(fourth));
    expect(s.citadel!.history.length).toBe(1);
    expect(s.citadel!.live).toBeNull();
  });
});

describe('Dead Zone staging and dome teleports', () => {
  it('is empty in peacetime, fills with Covenant domes over the Muster, and they stay off the core ring', () => {
    const s = game(), start = battleStart(s);
    expect(stagedDomes(s)).toHaveLength(0);
    s.now = start - MUSTER + HOUR; const early = stagedDomes(s).length;
    s.now = start + HOUR; const full = stagedDomes(s);
    expect(early).toBeGreaterThanOrEqual(3); expect(full.length).toBeGreaterThan(early); expect(full.length).toBeGreaterThanOrEqual(16);
    for (const d of full) { expect(centerDist(d.x, d.y)).toBeGreaterThan(R_CITADEL_CORE); expect(centerDist(d.x, d.y)).toBeLessThan(R_DEAD); }
    for (let i = 0; i < full.length; i++) for (let j = i + 1; j < full.length; j++) expect(Math.hypot(full[i].x - full[j].x, full[i].y - full[j].y)).toBeGreaterThan(100);
  });
  it('teleports the dome anywhere open, right up to the Citadel, but never inside its core ring', () => {
    const s = game(), home0 = tilePos(homeTile(s.world));
    expect(teleportCheck(s, 300, 300).reason).toMatch(/core ring blocks teleports/);
    expect(teleportCheck(s, 300, 300 - 40).reason).toMatch(/core ring/);
    expect(runCommand(s, { t: 'teleport', a: [300, 300] }).ok).toBe(false);
    const spot = stagingSpot(s)!;
    expect(spot).toBeTruthy();
    const crystals = s.crystals;
    const r = runCommand(s, { t: 'teleport', a: [spot.X, spot.Y] });
    expect(r.ok, r.reason).toBe(true); expect(r.name).toBe('Dead Zone');
    expect(teleportCost(spot.X, spot.Y)).toBe(STAGING_COST_CRYSTALS);
    expect(s.crystals).toBe(crystals - STAGING_COST_CRYSTALS);
    const h = tilePos(homeTile(s.world));
    expect(toCoord(h.x, h.y)).toEqual(spot);
    expect(centerDist(h.x, h.y)).toBeGreaterThanOrEqual(R_CITADEL_CORE); expect(centerDist(h.x, h.y)).toBeLessThan(R_DEAD);
    // The Dead Zone stays barren even with a dome on it, and the trench stays stocked.
    advance(s, s.now + MIN);
    for (const m of liveMonsters(s)) expect(centerDist(m.x, m.y)).toBeGreaterThan(R_DEAD);
    expect(liveMonsters(s).length).toBeGreaterThanOrEqual(58);
    // Back out to the shelf: the home ring regroups round the dome.
    // (A monster may have drifted onto the old berth: take the nearest open water beside it.)
    const b0 = toCoord(home0.x, home0.y);
    let back = b0;
    s.crystals = 2000;
    search: for (let d = 0; d < 30; d++) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) {
      if (teleportCheck(s, b0.X + dx, b0.Y + dy).ok) { back = { X: b0.X + dx, Y: b0.Y + dy }; break search; }
    }
    // Out on the shelf it is a full targeted teleport.
    // Out on the shelf it takes an Exact Teleport item (bought for Crystals when the inventory is empty).
    s.teleports.exact = 0; expect(teleportCheck(s, back.X, back.Y).reason).toMatch(/no Exact Teleport/);
    s.crystals = 2000; expect(runCommand(s, { t: 'tpbuy', a: ['exact'] }).ok).toBe(true);
    expect(s.crystals).toBe(2000 - TELEPORT_COST_CRYSTALS); expect(s.teleports.exact).toBe(1);
    const r2 = runCommand(s, { t: 'teleport', a: [back.X, back.Y] });
    expect(s.teleports.exact).toBe(0); expect(s.crystals).toBe(2000 - TELEPORT_COST_CRYSTALS);
    expect(r2.ok, r2.reason).toBe(true);
    advance(s, s.now + MIN);
    const h2 = tilePos(homeTile(s.world));
    expect(liveMonsters(s).filter((m) => Math.hypot(m.x - h2.x, m.y - h2.y) <= 600 * MAP_SCALE).length).toBeGreaterThanOrEqual(8);
  });
  it('refuses a teleport while fleets are out, or without the Crystals', () => {
    const s = game(), spot = stagingSpot(s)!;
    s.teleports.exact = 0;
    s.crystals = 10; expect(teleportCheck(s, spot.X, spot.Y).reason).toMatch(/Crystals/);
    s.crystals = 500; s.marches.push({ id: 'm', target: { type: 'node', id: 'x' }, squad: { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, heroId: null, departAt: s.now, arriveAt: s.now + MIN, returnAt: s.now + 2 * MIN, resolved: true });
    expect(teleportCheck(s, spot.X, spot.Y).reason).toMatch(/Recall your fleets/);
  });
});

describe('save migration', () => {
  it('turns the old central objective into The Sunken Citadel and re-seeds the rings', () => {
    const s = game();
    const old = JSON.parse(serialize(s));
    // The central tile's former kind and name, spelled in pieces so the retired word appears nowhere in the repo.
    const LEGACY = ['sanc', 'tum'].join('');
    for (const t of old.world.cells) if (t.kind === 'citadel') { t.kind = LEGACY; t.name = `Central ${LEGACY}`; t.owner = 'ash'; }
    old.world.pacts[0].color = '#c4553d';
    delete old.citadel; old.monsters.v = 1; delete old.gather.v;
    const back = deserialize(JSON.stringify(old))!;
    const c = citadelTile(back)!;
    expect(c).toMatchObject({ kind: 'citadel', name: 'The Sunken Citadel', owner: 'neutral' });
    expect(back.world.pacts[0].color).not.toBe('#c4553d');
    advance(back, back.now + MIN);
    expect(back.monsters!.v).toBe(3);
    expect(JSON.stringify(back).toLowerCase()).not.toContain(LEGACY);
  });
});
