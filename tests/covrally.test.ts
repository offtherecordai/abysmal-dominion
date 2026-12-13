import { describe, expect, it } from 'vitest';
import { handleAct, handleLoad, setupLeaderboards, transact } from '../server/src/game';
import { handleDev, handlePactCreate, handlePactJoin, handlePacts } from '../server/src/social';
import { handleRallyJoin, handleRallyList } from '../server/src/covrally';
import { handleCovReports } from '../server/src/covreports';
import { FakeNakama, ctxFor } from './fakeNakama';
import { huntTarget } from '../src/core/spawns';
import type { GameState } from '../src/core/state';

const T0 = 1_700_000_000_000, MIN = 60_000;
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', C = 'cccccccc-0000-4000-8000-000000000003', D = 'dddddddd-0000-4000-8000-000000000004';
const SQUAD = { ironclad: 300, rifleman: 200, sapper: 100, rally: 20 };

function setup() {
  const nk = new FakeNakama(); setupLeaderboards(nk, logger);
  let t = T0; const now = () => t;
  const dev = { ALLOW_DEV_RESET: 'true', OWNER_USER_IDS: `${A};${B};${C};${D}` };
  for (const id of [A, B, C, D]) handleLoad(ctxFor(id, dev), nk, now);
  handleDev(ctxFor(A, dev), nk, JSON.stringify({ crystals: 1000 }), now);
  handlePactCreate(ctxFor(A), nk, JSON.stringify({ name: 'Brine Wardens', tag: 'bw' }), now);
  const id = handlePacts(ctxFor(B), nk, now).open[0].id;
  for (const u of [B, C]) handlePactJoin(ctxFor(u), nk, JSON.stringify({ id }), now);
  // Battle-ready fleets with Goliaths, a strong Drydock and plenty of Oxygen for everyone.
  for (const u of [A, B, C, D]) transact(nk, ctxFor(u), now, (s: GameState) => {
    s.tutorial = { ...s.tutorial, done: true };
    s.plots.p_magmacore.level = 20; s.plots.p_barracks = { building: 'barracks', level: 20 };
    s.troops = { ironclad: 3000, rifleman: 3000, sapper: 3000, rally: 200 }; s.charge = 500;
  }, logger);
  return { nk, now, tick: (ms: number) => { t += ms; } };
}
/** A leads a rally on a Trench Kraken on the map. */
function aLeads(nk: FakeNakama, now: () => number) {
  const s = handleLoad(ctxFor(A), nk, now).state;
  const spawn = huntTarget(s, 'sentinel');
  expect(spawn, 'a Kraken is on the map').toBeTruthy();
  const r = handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'march', a: ['monster', `sentinel:${spawn!.id}`, SQUAD, []] }] }), now);
  expect(r.results?.[0]).toMatchObject({ ok: true });
  return r.state.marches.find((m) => m.rally?.you)!;
}

describe('Real Covenant rallies (three real accounts)', () => {
  it('members see the rally, join with their own fleets; outsiders cannot; no NPCs join', () => {
    const { nk, now } = setup();
    nk.notifications = [];
    const lead = aLeads(nk, now);
    expect(lead.rally?.realId).toBeTruthy();
    expect(lead.rally?.joiners).toHaveLength(0); // no simulated members online
    expect(nk.notifications.filter((n) => (n.content as { kind?: string }).kind === 'rally').map((n) => n.userId).sort()).toEqual([B, C].sort());
    const list = handleRallyList(ctxFor(B), nk, now, logger);
    expect(list.open).toHaveLength(1);
    expect(list.open[0].members).toHaveLength(1);
    const id = list.open[0].id;
    const jb = handleRallyJoin(ctxFor(B), nk, JSON.stringify({ id, squad: SQUAD, heroes: [] }), now, logger);
    expect(jb.result).toMatchObject({ ok: true });
    expect(jb.state.troops.rally).toBe(200 - SQUAD.rally);
    expect(handleRallyJoin(ctxFor(B), nk, JSON.stringify({ id, squad: SQUAD, heroes: [] }), now, logger).result.ok).toBe(false);
    expect(handleRallyJoin(ctxFor(C), nk, JSON.stringify({ id, squad: SQUAD, heroes: [] }), now, logger).result).toMatchObject({ ok: true });
    expect(handleRallyJoin(ctxFor(D), nk, JSON.stringify({ id, squad: SQUAD, heroes: [] }), now, logger).result).toMatchObject({ ok: false, reason: 'Join a Covenant first' });
    expect(handleRallyJoin(ctxFor(B), nk, JSON.stringify({ id, squad: { ironclad: 10, rifleman: 0, sapper: 0, rally: 0 }, heroes: [] }), now, logger).result.ok).toBe(false);
    expect(handleRallyList(ctxFor(A), nk, now, logger).open[0].members.map((m) => m.you)).toEqual([true, false, false]);
  });

  it('at launch the battle is fought once: every participant gets the same outcome, report and share of homecoming', () => {
    const { nk, now, tick } = setup();
    aLeads(nk, now);
    const id = handleRallyList(ctxFor(B), nk, now, logger).open[0].id;
    handleRallyJoin(ctxFor(B), nk, JSON.stringify({ id, squad: SQUAD, heroes: [] }), now, logger);
    handleRallyJoin(ctxFor(C), nk, JSON.stringify({ id, squad: SQUAD, heroes: [] }), now, logger);
    tick(5 * MIN + 1000); // the muster ends
    const b = handleLoad(ctxFor(B), nk, now).state; // any member's request settles it
    const out = (s: GameState) => s.marches.find((m) => m.rally?.realId === id)?.rallyOutcome;
    const a = handleLoad(ctxFor(A), nk, now).state, c = handleLoad(ctxFor(C), nk, now).state;
    for (const s of [a, b, c]) expect(out(s), s.commander).toBeTruthy();
    expect(out(a)!.members).toBe(3);
    expect(JSON.stringify(out(b)!.rep)).toBe(JSON.stringify(out(a)!.rep));
    expect(JSON.stringify(out(c)!.rep)).toBe(JSON.stringify(out(a)!.rep));
    const totalStart = Object.values(out(a)!.rep.attackerStart).reduce((x, n) => x + n, 0);
    expect(totalStart).toBe(3 * (SQUAD.ironclad + SQUAD.rifleman + SQUAD.sapper + SQUAD.rally));
    expect(handleRallyList(ctxFor(C), nk, now, logger).recent[0].outcome?.members).toBe(3);
    // The fleets reach the Kraken, fight with the shared result and come home.
    tick(60 * MIN);
    const reports = [A, B, C].map((u) => handleLoad(ctxFor(u), nk, now).state).map((s) => ({ s, rep: s.reports.find((r) => r.kind === 'rally') }));
    const won = out(a)!.won;
    for (const { s, rep } of reports) {
      expect(s.marches.some((m) => m.rally?.realId === id), s.commander).toBe(false);
      expect(rep, s.commander).toBeTruthy();
      expect(rep!.won ?? rep!.title).toBeTruthy();
    }
    const homecoming = reports.map(({ s }) => s.troops.ironclad + s.troops.rifleman + s.troops.sapper + s.troops.rally);
    // Everyone started from the same troops and sent the same squad: the same share came back to each.
    expect(new Set(homecoming).size).toBe(1);
    expect(typeof won).toBe('boolean');
    // All three battles went onto the Covenant's shared archive, once each, and any member can read it.
    const archive = handleCovReports(ctxFor(B), nk).reports.filter((r) => r.kind === 'rally');
    expect(archive.map((r) => r.userId).sort()).toEqual([A, B, C].sort());
    expect(archive.every((r) => r.won === won && r.allies === 2)).toBe(true);
    for (const u of [A, B, C]) handleLoad(ctxFor(u), nk, now);
    expect(handleCovReports(ctxFor(A), nk).reports.filter((r) => r.kind === 'rally')).toHaveLength(3);
    expect(handleCovReports(ctxFor(D), nk).reports).toHaveLength(0);
  });

  it('a rally called off before launch leaves the board', () => {
    const { nk, now } = setup();
    const lead = aLeads(nk, now);
    expect(handleRallyList(ctxFor(B), nk, now, logger).open).toHaveLength(1);
    handleAct(ctxFor(A), nk, JSON.stringify({ cmds: [{ t: 'rallycancel', a: [lead.id] }] }), now);
    expect(handleRallyList(ctxFor(B), nk, now, logger).open).toHaveLength(0);
  });
});
