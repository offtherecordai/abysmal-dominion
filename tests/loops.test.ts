import * as X from '../src/core/sublevel';
import { STATE_LAUNCH } from '../src/core/stateage';
import { describe, expect, it } from 'vitest';
import { TROOPS, squadSize } from '../src/data/troops';
import { SEA_MONSTERS } from '../src/data/content';
import { DOCTRINE_BY_ID, DONATIONS_PER_DAY, FOUND_COST_CRYSTALS, RALLY_WINDOW_MS } from '../src/data/covenant';
import { heroXpNeed, MANUAL_XP } from '../src/data/heroes';
import * as A from '../src/core/actions';
import * as C from '../src/core/covenant';
import * as E from '../src/core/economy';
import { levelUp, manualsToNext, skillUp } from '../src/core/heroes';
import { nodeById } from '../src/core/gather';
import { fileReport, REPORT_CAP, unreadReports } from '../src/core/reports';
import { simulateBattle } from '../src/core/combat';
import { runCommand } from '../src/core/commands';
import { deserialize, serialize } from '../src/core/save';
import { newGame, type GameState } from '../src/core/state';
import { advance } from '../src/core/tick';

const T0 = 1_700_000_000_000;
const rich = (s: GameState) => { for (const r of ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const) s.resources[r] = 1e8; s.crystals = 1e5; return s; };
const game = () => { const s = rich(newGame(T0)); s.troops = { sapper: 200, rifleman: 200, ironclad: 200, rally: 5 }; advance(s, s.now); return s; };
const hero = (s: GameState, id: string, stars = 2) => { s.heroes[id] = { id, stars, step: (stars - 1) * 5, level: 5, xp: 0, signatures: 0, skills: [1, 1, 1], gear: {} }; };

describe('Submarine Drydock', () => {
  it('trains the four troop types; the Goliath unlocks at Drydock Lv 3', () => {
    const s = game();
    s.plots.p_barracks.level = 1;
    expect(runCommand(s, { t: 'train', a: ['rally', 1] }).ok).toBe(false);
    s.plots.p_barracks.level = 3;
    const before = s.troops.rally;
    expect(runCommand(s, { t: 'train', a: ['rally', 2] }).ok).toBe(true);
    advance(s, s.queues.train!.endAt);
    expect(s.troops.rally).toBe(before + 2);
    for (const c of ['sapper', 'rifleman', 'ironclad'] as const) expect(TROOPS[c].strongVs).toBeTruthy();
  });
  it('Torpedo Lathe research (Trench Engineering) cuts commissioning time', () => {
    const s = game();
    const slow = E.trainTime(s, 'ironclad', 100);
    s.research.torpedo_lathes = 5;
    expect(E.trainTime(s, 'ironclad', 100)).toBeLessThan(slow);
  });
  it('a batch can be finished instantly with Crystals', () => {
    const s = game();
    runCommand(s, { t: 'train', a: ['sapper', 50] });
    const crystals = s.crystals, before = s.troops.sapper;
    expect(runCommand(s, { t: 'crystalfinish', a: [s.queues.train!.id] }).ok).toBe(true);
    expect(s.crystals).toBeLessThan(crystals);
    expect(s.troops.sapper).toBe(before + 50);
  });
});

describe('Trench Medbay', () => {
  it('capacity scales with the Medbay level', () => {
    const s = game();
    s.plots.p_dome.level = 1; const a = E.hospitalCap(s);
    s.plots.p_dome.level = 5; expect(E.hospitalCap(s)).toBe(a + 4 * 160);
  });
  it('repairs a batch on a timer, in proportion across classes', () => {
    const s = game();
    s.wounded = { sapper: 30, rifleman: 10, ironclad: 0, rally: 0 };
    const batch = A.repairBatch(s.wounded, 20);
    expect(squadSize(batch)).toBe(20);
    expect(batch.sapper).toBe(15);
    expect(runCommand(s, { t: 'repair', a: [batch] }).ok).toBe(true);
    expect(s.wounded.sapper).toBe(15);
    expect(runCommand(s, { t: 'repair', a: [batch] }).ok).toBe(false); // bay busy
    const home = s.troops.sapper;
    advance(s, s.queues.repair!.endAt);
    expect(s.queues.repair).toBeNull();
    expect(s.troops.sapper).toBe(home + 15);
  });
  it('instant repair spends Crystals and returns the subs at once', () => {
    const s = game();
    s.wounded = { sapper: 0, rifleman: 0, ironclad: 40, rally: 0 };
    const crystals = s.crystals, home = s.troops.ironclad;
    expect(runCommand(s, { t: 'instantrepair', a: [{ ironclad: 40, rifleman: 0, sapper: 0, rally: 0 }] }).ok).toBe(true);
    expect(s.crystals).toBeLessThan(crystals);
    expect(s.troops.ironclad).toBe(home + 40);
    expect(squadSize(s.wounded)).toBe(0);
  });
  it('a lost hunt sends damaged subs to the Medbay and files a readable report', () => {
    // a grown state (Week 3+), where the Trench Hydra roams
    const s = rich(newGame(STATE_LAUNCH + 21 * 86_400_000)); advance(s, s.now);
    s.troops = { sapper: 5, rifleman: 5, ironclad: 5, rally: 0 };
    const b = SEA_MONSTERS.find((x) => x.id === 'lev6')!;
    expect(A.sendMarch(s, { type: 'monster', id: b.id }, { sapper: 5, rifleman: 5, ironclad: 5, rally: 0 }, []).ok).toBe(true);
    advance(s, s.marches[0].arriveAt + 1);
    const r = s.reports[0];
    expect(r.won).toBe(false);
    expect(squadSize(r.damaged) + squadSize(r.lost)).toBeGreaterThan(0);
    expect(squadSize(s.wounded)).toBe(squadSize(r.damaged));
  });
});

describe('Heroes', () => {
  it('Combat Manuals level a hero and carry leftover XP', () => {
    const s = game(); hero(s, 'caspian');
    const h = s.heroes.caspian!;
    s.combatManuals = 100;
    const need = manualsToNext(h);
    expect(levelUp(s, 'caspian', 1)).toBe(1);
    expect(s.combatManuals).toBe(100 - need);
    expect(h.xp).toBe(need * MANUAL_XP - heroXpNeed(5));
    expect(runCommand(s, { t: 'herolevel', a: ['caspian', 999] }).ok).toBe(true);
    expect(h.level).toBeGreaterThan(6);
  });
  it('skills cap at stars + 1', () => {
    const s = game(); hero(s, 'caspian', 1); s.skillManuals = 1000;
    expect(skillUp(s, 'caspian', 2)).toBe(true);
    expect(skillUp(s, 'caspian', 2)).toBe(false);
  });
  it('a fleet sails with up to 3 heroes, and all of them are busy while it is out', () => {
    const s = game(); hero(s, 'caspian'); hero(s, 'mara'); hero(s, 'silas');
    const squad = { sapper: 20, rifleman: 20, ironclad: 20, rally: 0 };
    expect(A.sendMarch(s, { type: 'monster', id: 'eel1' }, squad, ['caspian', 'mara', 'silas']).ok).toBe(true);
    for (const id of ['caspian', 'mara', 'silas']) expect(A.heroBusy(s, id)).toBe(true);
    expect(s.marches[0].heroIds).toEqual(['caspian', 'mara', 'silas']);
  });
});

describe('Trench Map: Searchlight costs and dredging', () => {
  it('hunts cost their Charge, tile assaults cost 10, radar dispatches are free', () => {
    const s = game();
    const c0 = s.charge;
    A.sendMarch(s, { type: 'monster', id: 'eel1' }, { sapper: 10, rifleman: 0, ironclad: 0, rally: 0 }, []);
    expect(s.charge).toBe(c0 - 8);
    expect(A.ASSAULT_CHARGE).toBe(10);
  });
  it('a dredging fleet holds at the pocket, then hauls the resource home with no Charge spent', () => {
    const s = game();
    const node = s.gather.nodes.find((n) => n.kind === 'kelp')!;
    const kelp = s.resources.rations, charge = s.charge;
    expect(runCommand(s, { t: 'gather', a: [node.id, { sapper: 50, rifleman: 0, ironclad: 0, rally: 0 }, []] }).ok).toBe(true);
    const m = s.marches[0];
    expect(s.charge).toBe(charge);
    expect(m.holdUntil).toBeGreaterThan(m.arriveAt);
    expect(m.gather!.amount).toBe(Math.min(node.amount, 50 * TROOPS.sapper.cargo));
    advance(s, m.returnAt + 1);
    expect(s.marches).toHaveLength(0);
    expect(s.resources.rations).toBeGreaterThan(kelp);
    expect(nodeById(s, node.id)!.amount).toBeLessThan(node.max);
  });
  it('one fleet per node', () => {
    const s = game();
    const node = s.gather.nodes[0];
    expect(A.sendGather(s, node.id, { sapper: 10, rifleman: 0, ironclad: 0, rally: 0 }, []).ok).toBe(true);
    const again = A.sendGather(s, node.id, { sapper: 10, rifleman: 0, ironclad: 0, rally: 0 }, []);
    expect(again.ok ? '' : again.reason).toMatch(/already holds this Strata Pocket/);
  });
});

describe('Covenant', () => {
  it('join, Assist All for Honor, and found your own for Crystals', () => {
    const s = game();
    expect(C.inCovenant(s)).toBe(false);
    expect(runCommand(s, { t: 'assistall', a: [] }).ok).toBe(false);
    expect(runCommand(s, { t: 'covjoin', a: ['brt'] }).ok).toBe(true);
    s.now += 30 * 60_000;
    const r = runCommand(s, { t: 'assistall', a: [] });
    expect(r.ok).toBe(true);
    expect(s.covenant.honor).toBeGreaterThan(0);
    expect(runCommand(s, { t: 'covleave', a: [] }).ok).toBe(true);
    const crystals = s.crystals;
    expect(runCommand(s, { t: 'covfound', a: ['Deep Lantern Order', 'DLO'] }).ok).toBe(true);
    expect(s.crystals).toBe(crystals - FOUND_COST_CRYSTALS);
    expect(s.covenant.tag).toBe('DLO');
  });
  it('donations level a Doctrine, which then buffs the fleet', () => {
    const s = game();
    runCommand(s, { t: 'covjoin', a: ['abw'] });
    for (let i = 0; i < DONATIONS_PER_DAY; i++) runCommand(s, { t: 'donate', a: ['drydock', 'alloy'] });
    expect(runCommand(s, { t: 'donate', a: ['drydock', 'alloy'] }).ok).toBe(false); // daily limit
    expect(s.covenant.doctrines.drydock.level).toBeGreaterThan(0);
    expect(E.covenantBonus(s, 'drydock')).toBe(s.covenant.doctrines.drydock.level * DOCTRINE_BY_ID.drydock.pctPerLevel);
  });
  it('Kraken rallies need a Goliath, gather for 5 minutes, then launch', () => {
    const s = game();
    const kraken = SEA_MONSTERS.find((b) => b.rally)!;
    const squad = { sapper: 50, rifleman: 50, ironclad: 50, rally: 0 };
    expect(C.startRally(s, { type: 'monster', id: kraken.id }, { ...squad, rally: 1 }, []).ok).toBe(false); // no covenant
    runCommand(s, { t: 'covjoin', a: ['hdv'] });
    expect(C.startRally(s, { type: 'monster', id: kraken.id }, squad, []).ok).toBe(false); // no Goliath
    expect(runCommand(s, { t: 'march', a: ['monster', kraken.id, { ...squad, rally: 1 }, []] }).ok).toBe(true);
    const m = s.marches[0];
    expect(m.departAt - s.now).toBe(RALLY_WINDOW_MS);
    expect(m.rally!.joiners.length).toBeGreaterThan(0);
    advance(s, m.departAt + 1000);
    expect(C.rallyArrived(m, s.now)).toHaveLength(m.rally!.joiners.length);
  });
  it('a rally can be called off while it gathers', () => {
    const s = game();
    runCommand(s, { t: 'covjoin', a: ['hdv'] });
    const kraken = SEA_MONSTERS.find((b) => b.rally)!;
    const home = { ...s.troops };
    runCommand(s, { t: 'march', a: ['monster', kraken.id, { sapper: 10, rifleman: 0, ironclad: 0, rally: 1 }, []] });
    expect(runCommand(s, { t: 'rallycancel', a: [s.marches[0].id] }).ok).toBe(true);
    expect(s.troops).toEqual(home);
  });
});

describe('Sublevel and reports', () => {
  it('sublevel battles cost no subs; the salvage pod pays manuals', () => {
    const s = game();
    const home = { ...s.troops };
    const r = runCommand(s, { t: 'expfight', a: [] });
    expect(r.ok).toBe(true);
    expect(r.won).toBe(true);
    expect(s.troops).toEqual(home);
    expect(s.sublevel.stage).toBe(1);
    s.now += 6 * 3600_000;
    const manuals = s.combatManuals;
    expect(X.salvage(s).loot.heroXp).toBeGreaterThan(1);
    A.claimIdle(s);
    expect(s.combatManuals).toBeGreaterThan(manuals);
  });
  it('older clients\' vanguard fills the first formation slots', () => {
    const s = game(); hero(s, 'caspian'); hero(s, 'mara');
    expect(A.vanguard(s)[0]).toBeTruthy();
    expect(runCommand(s, { t: 'vanguard', a: [['mara']] }).ok).toBe(true);
    expect(A.vanguard(s)[0]).toBe('mara');
  });
  it('keeps the newest 20 reports and counts unread ones', () => {
    const s = game();
    const b = simulateBattle(s, s.troops, { tier: 1, attackPct: 0, defensePct: 0, hpPct: 0 }, { sapper: 1, rifleman: 0, ironclad: 0, rally: 0 }, { tier: 1, attackPct: 0, defensePct: 0, hpPct: 0 });
    for (let i = 0; i < 25; i++) fileReport(s, 'hunt', `Hunt ${i}`, b);
    expect(s.reports).toHaveLength(REPORT_CAP);
    expect(s.reports[0].title).toBe('Hunt 24');
    expect(unreadReports(s)).toBe(REPORT_CAP);
    runCommand(s, { t: 'reportsread', a: [] });
    expect(unreadReports(s)).toBe(0);
  });
});

describe('save migration', () => {
  it('an old save gets Goliath slots, Combat Manuals and a Covenant', () => {
    const s = newGame(T0);
    const raw = JSON.parse(serialize(s));
    delete raw.covenant; delete raw.gather; delete raw.reports; delete raw.combatManuals; delete raw.armory;
    delete raw.troops.rally; delete raw.wounded.rally; delete raw.queues.repair;
    for (const h of Object.values(raw.heroes) as { skills: number[]; xp?: number }[]) { h.skills = h.skills.slice(0, 2); delete h.xp; }
    const out = deserialize(JSON.stringify(raw))!;
    expect(out.troops.rally).toBe(0);
    expect(out.wounded.rally).toBe(0);
    expect(out.queues.repair).toBeNull();
    expect(out.combatManuals).toBeGreaterThanOrEqual(60);
    expect(C.inCovenant(out)).toBe(true);
    expect(out.heroes.rory!.skills).toHaveLength(3);
    expect(out.heroes.rory!.xp).toBe(0);
    expect(Array.isArray(out.reports)).toBe(true);
  });
});
