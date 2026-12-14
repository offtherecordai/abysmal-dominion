/**
 * Every player action that changes game state, in one table. The browser runs these locally for instant
 * feedback; the game server runs the *same* functions authoritatively. Arguments arrive as untrusted JSON,
 * so every handler validates types and ranges before touching state.
 */
import * as Wr from './wars';
import * as Bc from './beacons';
import { claimAllPass } from '../monetization/seasonPass';
import { freeScan } from './heroes';
import * as Av from './avatar';
import { BADGES, LOCKS, type LockId } from './covorder';
import * as Fr from './ops/freighterEscort';
import * as Su from './systems/covenantSurge';
import * as Pb from './systems/benthicProbes';
import { ISOTOPE_KINDS, RIG_SLOTS, SYMBIONT_IDS } from './systems/state';
import * as Rg from './systems/pressureRig';
import * as Dr from './systems/trenchDirective';
import * as Vt from './systems/pressureVault';
import { applyGrants } from './grants';
import { RETIRED_COMMANDS } from './retired';
import { activateOverdrive } from './storm';
import { BUILDINGS, type BuildingId } from '../data/buildings';
import type { EventId } from '../data/content';
import { SEA_MONSTERS, SERVER_EVENTS } from '../data/content';
import { GEAR_SLOTS, HERO_BY_ID, LEGACY_GEAR_SLOT, type GearSlot } from '../data/heroes';
import { TROOP_CLASSES, type Squad, type TroopClass } from '../data/troops';
import { purchaseSoft } from '../monetization/store';
import { offerSeen } from '../monetization/offers';
import { claimMail } from '../platform/liveops';
import * as A from './actions';
import * as X from './sublevel';
import * as Ar from './ops/crucible';
import * as Dv from './ops/rogueliteDive';
import * as So from './ops/sonarSalvage';
import * as Tr from './ops/leviathanTrial';
import { DECREES, TITLES, type Decree, type TitleId } from './reign';
import type { Tap } from './expsim';
import * as I from './intel';
import { convertBlanks, enhanceGear, equipGear, isRecruited, levelUp, masterGear, promote, recruitHero, relayScan, skillUp, swapGear, toggleFav, unequipGear, type ScanResult } from './heroes';
import * as C from './covenant';
import { claimGift } from './covgifts';
import * as Lp from './loops';
import { STOCK_SLOTS, buyStock, refreshStock } from './dailystock';
import * as Te from './territory';
import * as Sn from './sonar';
import * as Dd from './drydock';
import * as Cu from './catchup';
import { ACCORDS, PIN_KINDS } from '../data/territory';
import * as Cit from './citadel';
import { markReportsRead } from './reports';
import * as P from './progress';
import * as V from './pvp';
import { VEIL_TIERS, useVeil } from './veil';
import * as B from './breach';
import * as Pf from './profile';
import * as Wd from './warden';
import { ENFORCER_ACTIONS, enforcerClaim, enforcerGrant } from './enforcer';
import { LOGIN_BONUS_POINTS, claimLive, claimLiveAll, type LiveId } from './liveops';
import { claimCmdChest, claimCmdPoints } from './cmdrank';
const LIVE_IDS: readonly LiveId[] = ['mobilize', 'hunt', 'dredge'];
import type { GameState } from './state';
import { advance } from './tick';
import { GRID } from './mapgeo';
import * as Nv from './minigames/navigator';
import * as As from './minigames/assault';
import * as Rx from './minigames/reactor';
import * as Wk from './minigames/wreck';
import * as Dc from './minigames/discovery';
import * as Ru from './minigames/ruins';
import * as Cw from './crew';
import * as Wh from './wrath';
import { CHAPTER_GATE } from './chapters';
import * as Bk from './blackcurrent';
import * as Sp from './sparring';
import * as Pg from './powergrid';
import * as St from './stance';
import * as Fl from './fleetlook';

export interface Command { t: string; a?: unknown[] }
export interface CommandResult { ok: boolean; reason?: string; won?: boolean; scans?: ScanResult[]; name?: string; /** Random Teleport: where the dome landed. */ X?: number; Y?: number; /** Abyssal Roulette: the wedges the spin landed on. */ picks?: number[]; /** Harvest: resources gained. */ gained?: number; /** A mini-game run as the rules scored it. */ run?: object }

class BadArgs extends Error {}
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

function str(a: unknown[], i: number, optional = false): string {
  const v = a[i];
  if (optional && (v === undefined || v === null || v === '')) return '';
  // Reject inherited property names (toString, __proto__…) so lookups like PLOTS[id] can never hit the prototype.
  if (typeof v !== 'string' || v.length > 80 || FORBIDDEN.has(v) || v in Object.prototype) throw new BadArgs();
  return v;
}
function int(a: unknown[], i: number, min: number, max: number): number {
  const v = a[i];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new BadArgs();
  return v;
}
function oneOf<T extends string>(a: unknown[], i: number, allowed: readonly T[]): T {
  const v = str(a, i);
  if (!(allowed as readonly string[]).includes(v)) throw new BadArgs();
  return v as T;
}
function squad(a: unknown[], i: number): Squad {
  const v = a[i] as Record<string, unknown> | undefined;
  if (!v || typeof v !== 'object') throw new BadArgs();
  const out = {} as Squad;
  for (const c of TROOP_CLASSES) {
    // Older clients send no Goliath count.
    const n = c === 'rally' && v[c] === undefined ? 0 : v[c];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 1e7) throw new BadArgs();
    out[c] = n;
  }
  return out;
}
/** A gear slot, accepting the pre-rename names (cuirass, sigil) older clients still send. */
function gearSlot(a: unknown[], i: number): GearSlot {
  const v = str(a, i);
  const slot = (LEGACY_GEAR_SLOT[v] ?? v) as GearSlot;
  if (!GEAR_SLOTS.includes(slot)) throw new BadArgs();
  return slot;
}
function hero(s: GameState, a: unknown[], i: number): string | null {
  const id = str(a, i, true);
  if (!id) return null;
  if (!Object.prototype.hasOwnProperty.call(s.heroes, id) || !isRecruited(s.heroes[id])) throw new BadArgs();
  return id;
}
/** Up to three recruited heroes: an array of ids, or a single id / '' from older clients. */
function heroes(s: GameState, a: unknown[], i: number): string[] {
  const v = a[i];
  if (!Array.isArray(v)) { const one = hero(s, a, i); return one ? [one] : []; }
  if (v.length > 3) throw new BadArgs();
  return v.map((_, j) => hero(s, v, j)).filter((x): x is string => !!x);
}

/** Five formation slots: hero ids, '' for empty. */
function formationArg(s: GameState, a: unknown[], i: number): string[] {
  const v = a[i];
  if (!Array.isArray(v) || v.length > X.SLOTS) throw new BadArgs();
  return v.map((_, j) => hero(s, v, j) ?? '');
}
/** Manual-mode Ultimate taps: at most 400 [tick, unit] pairs. */
function taps(a: unknown[], i: number): Tap[] {
  const v = a[i];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 400) throw new BadArgs();
  return v.map((p) => {
    if (!Array.isArray(p) || p.length !== 2) throw new BadArgs();
    return [int(p, 0, 1, 100_000), int(p, 1, 0, 4)] as Tap;
  });
}
const ok = (msg?: string): CommandResult => ({ ok: true, name: msg });
const no = (reason: string): CommandResult => ({ ok: false, reason });
const res = (r: A.ActionResult): CommandResult => (r.ok ? { ok: true } : { ok: false, reason: r.reason });
const bool = (b: boolean, reason: string): CommandResult => (b ? { ok: true } : no(reason));
const finishTimers = (s: GameState, r: CommandResult) => { advance(s, s.now + 1); return r; };

const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[];
const BADGE_IDS = BADGES.map((b) => b.id);
const LOCK_IDS = LOCKS.map((l) => l.id);
/** Commands a Warlord's lock switch stops for every member until the Warlord turns it off. */
const LOCKED_BY: Partial<Record<string, LockId>> = {
  pindrop: 'notices', pinclear: 'notices', huntstart: 'notices', behemoth: 'notices', rallyhostile: 'notices', rallyjoin: 'notices',
  covgift: 'war', crucible: 'war', ocrucible: 'war', surgestart: 'war', surgehelp: 'war', citrelay: 'war', citdecree: 'war', cittitle: 'war', citspoils: 'war',
};
/** Five [singular, plural] title pairs from the client. */
const titlesArg = (a: unknown[]): [string, string][] => { const v = a[0]; if (!Array.isArray(v) || v.length !== 5) throw new BadArgs(); return v.map((p) => { if (!Array.isArray(p) || p.length !== 2) throw new BadArgs(); return [String(p[0] ?? '').slice(0, 40), String(p[1] ?? '').slice(0, 40)] as [string, string]; }); };
const EVENT_IDS = SERVER_EVENTS.map((e) => e.id) as EventId[];

// Chapter quests that measure power need the full power formula (registered here so client and server agree).
P.registerPowerFn(A.totalPower);

type Handler = (s: GameState, a: unknown[]) => CommandResult;
const loose = (r: { ok: boolean; reason?: string; name?: string }): CommandResult => (r.ok ? { ok: true, name: r.name } : no(r.reason ?? 'Not possible right now'));
const named = (r: { ok: true; name?: string } | { ok: false; reason: string }): CommandResult => (r.ok ? { ok: true, name: r.name } : { ok: false, reason: r.reason });

export const COMMANDS: Record<string, Handler> = {
  build: (s, a) => res(A.startBuild(s, str(a, 0))),
  buildnew: (s, a) => res(A.startBuild(s, str(a, 0), oneOf(a, 1, BUILDING_IDS))),
  research: (s, a) => res(A.startResearch(s, str(a, 0))),
  train: (s, a) => res(A.startTraining(s, oneOf(a, 0, TROOP_CLASSES), int(a, 1, 1, 100_000))),
  heal: (s) => res(A.healWounded(s)),
  accelerator: (s, a) => finishTimers(s, res(A.useAccelerator(s, str(a, 0), int(a, 1, 1, 1_000_000)))),
  crystalfinish: (s, a) => finishTimers(s, res(A.finishWithCrystals(s, str(a, 0)))),
  freefinish: (s, a) => finishTimers(s, res(A.freeFinish(s, str(a, 0)))),
  help: (s, a) => res(A.requestHelp(s, str(a, 0))),
  buy: (s, a) => { const r = purchaseSoft(s, str(a, 0)); return r.ok ? ok(r.name) : no(r.reason); },
  claimcard: (s, a) => res(A.claimCard(s, oneOf(a, 0, ['basic', 'elite'] as const))),
  passclaim: (s, a) => res(A.claimPassReward(s, int(a, 0, 1, 1000), oneOf(a, 1, ['free', 'premium'] as const))),
  passclaimall: (s) => { const g = claimAllPass(s); return g.length ? { ok: true } : { ok: false, reason: 'No Abyssal Pass tiers to claim yet' }; },
  equipskin: (s, a) => res(A.equipSkin(s, str(a, 0))),
  // Sonar Relay: spend Relay Beacons on scans (`recruit` is the name older apps still send).
  recruit: (s, a) => {
    const key = oneOf(a, 0, ['silver', 'gold'] as const), n = int(a, 1, 1, 10);
    const scans: ScanResult[] = [];
    for (let i = 0; i < n; i++) { const r = relayScan(s, key); if (!r) break; scans.push(r); }
    return scans.length ? { ok: true, scans } : no('No Relay Beacons of that kind');
  },
  beaconfree: (s) => bool(P.claimBeaconFree(s), 'Nothing to claim'),
  tutskip: (s) => bool(P.skipTutorial(s), 'The tutorial is already over'),
  settrench: (s, a) => { const n = int(a, 0, 1, 4); if ((s.trench ?? 1) === n) return no('Already your Trench'); s.trench = n; return { ok: true }; },
  recruitfree: (s, a) => { const r = freeScan(s, oneOf(a, 0, ['silver', 'gold'] as const)); return r ? { ok: true, scans: [r] } : no('The free Signal is still recharging'); },
  // Teleport the Home Dome to map coordinates (X, Y); the Citadel's core ring refuses.
  teleport: (s, a) => { const r = Cit.teleportDome(s, int(a, 0, 0, GRID - 1), int(a, 1, 0, GRID - 1)); return r.ok ? ok(r.name) : no(r.reason ?? 'Cannot teleport there'); },
  // The reigning Covenant's daily Citadel Tribute.
  tribute: (s) => { const r = Cit.claimTribute(s); return r.ok ? ok() : no(r.reason ?? 'Nothing to claim'); },
  // Recruit a hero with their BioTags, or promote a recruited one a sub-tier (`herostar` from older apps does either).
  herorecruit: (s, a) => { const r = recruitHero(s, str(a, 0)); return r.ok ? ok() : no(r.reason); },
  heropromote: (s, a) => { const r = promote(s, str(a, 0)); return r.ok ? ok(r.rankUp ? 'rank' : 'tier') : no(r.reason); },
  herostar: (s, a) => { const id = str(a, 0), r = isRecruited(s.heroes[id]) ? promote(s, id) : recruitHero(s, id); return r.ok ? ok() : no(r.reason); },
  heroblank: (s, a) => { const r = convertBlanks(s, str(a, 0), int(a, 1, 1, 10_000)); return r.ok ? ok() : no(r.reason); },
  // Feed Combat Manuals: one level, or up to `n` levels (999 = as far as the manuals and the cap allow).
  herolevel: (s, a) => { const n = a[1] === undefined ? 1 : int(a, 1, 1, 999); const d = levelUp(s, str(a, 0), n); return d ? ok(`+${d}`) : no('Not enough Combat Manuals (or the level cap is reached)'); },
  skillup: (s, a) => bool(skillUp(s, str(a, 0), int(a, 1, 0, 2) as 0 | 1 | 2), 'Cannot upgrade skill'),
  gearunequip: (s, a) => { const r = unequipGear(s, str(a, 0), gearSlot(a, 1)); return r ? no(r) : ok(); },
  gearequip: (s, a) => { const r = equipGear(s, str(a, 0), str(a, 1)); return r ? no(r) : ok(); },
  stance: (s, a) => { const r = St.setStance(s, str(a, 0), str(a, 1)); return r ? no(r) : ok(); },
  gridroute: (s, a) => { const r = Pg.setRoute(s, str(a, 0)); return r ? no(r) : ok(); },
  sparset: (s, a) => { const ids = Array.isArray(a[0]) ? (a[0] as unknown[]).slice(0, 5).map((x) => String(x).slice(0, 32)) : []; const r = Sp.setSparring(s, ids); return r.ok ? ok() : no(r.reason); },
  sparclaim: (s) => { const r = Sp.claimSparring(s); return r.ok ? ok(`+${r.levels}`) : no(r.reason); },
  gearswap: (s, a) => { const r = swapGear(s, str(a, 0), str(a, 1)); return r ? no(r) : ok(); },
  lookbuy: (s, a) => { const r = Fl.buyLook(s, str(a, 0)); return r.ok ? ok(r.name) : no(r.reason); },
  lookuse: (s, a) => { const r = Fl.toggleLook(s, str(a, 0)); return r.ok ? ok(r.on ? 'On' : 'Off') : no(r.reason); },
  herofav: (s, a) => { const id = str(a, 0); if (!HERO_BY_ID[id]) return no('Unknown hero'); return ok(toggleFav(s, id) ? 'Pinned' : 'Unpinned'); },
  // Enhancement: +1 level per step (an empty slot is forged first), up to 10 steps per command.
  gear: (s, a) => { const n = a[2] === undefined ? 1 : int(a, 2, 1, 10); const d = enhanceGear(s, str(a, 0), gearSlot(a, 1), n); return d ? ok(`+${d}`) : no('Not enough Ore, Gas or Alloy (or already +100)'); },
  // Mastery: reforge a star with Pulse Filaments.
  gearstar: (s, a) => { const r = masterGear(s, str(a, 0), gearSlot(a, 1)); return r ? no(r) : ok(); },
  claimquest: (s, a) => bool(P.claimQuest(s, str(a, 0)), 'Quest not complete'),
  chapterchest: (s) => bool(P.claimChapterChest(s), 'Chapter not complete'),
  claimmail: (s, a) => bool(claimMail(s, str(a, 0)), 'Mail unavailable'),
  claimdaily: (s, a) => bool(P.claimDaily(s, str(a, 0)), 'Not complete'),
  dailymilestone: (s, a) => bool(P.claimDailyMilestone(s, int(a, 0, 0, 20)), 'Not enough activity'),
  claimlogin: (s) => bool(!!P.claimLogin(s), 'Already claimed today'),
  cmdpoints: (s) => bool(claimCmdPoints(s) != null, 'Already claimed today'),
  cmdchest: (s) => bool(!!claimCmdChest(s), 'Already opened today'),
  claimloginbonus: (s) => bool(!!P.claimLoginBonus(s), `Earn ${LOGIN_BONUS_POINTS} activity points today first`),
  liveclaim: (s, a) => bool(!!claimLive(s, oneOf(a, 0, LIVE_IDS), int(a, 1, 0, 20)), 'Milestone not reached'),
  liveclaimall: (s, a) => bool(claimLiveAll(s, a[0] == null || a[0] === '' ? undefined : oneOf(a, 0, LIVE_IDS)).length > 0, 'Nothing to claim yet'),
  intelchest: (s, a) => bool(!!I.claimIntelChest(s, int(a, 0, 0, 10)), 'Not reached yet'),
  supply: (s) => bool(P.claimSupplyChest(s), 'Supply drop not ready'),
  eventclaim: (s, a) => bool(P.claimEventTier(s, oneOf(a, 0, EVENT_IDS), int(a, 1, 0, 50)), 'Tier not reached'),
  bounty: (s, a) => { const r = A.doBounty(s, str(a, 0)); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  expfight: (s) => { const r = A.sublevelBattle(s); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  vanguard: (s, a) => res(A.setVanguard(s, heroes(s, a, 0))),
  claimidle: (s) => { X.claimSalvage(s); return ok(); },
  // ---- Sub-Level Push ----
  xformation: (s, a) => named(X.setFormation(s, formationArg(s, a, 0))),
  xfight: (s, a) => {
    const g = int(a, 0, 1, 1_000_000), mode = oneOf(a, 1, ['auto', 'manual', 'quick'] as const);
    const r = X.fightStage(s, g, { manual: mode === 'manual', quick: mode === 'quick', taps: taps(a, 2) });
    return r.ok ? { ok: true, won: r.won, name: r.first ? 'first' : undefined } : no(r.reason);
  },
  xclaim: (s) => { X.claimSalvage(s); return ok(); },
  xfast: (s) => named(X.fastSalvage(s)),
  xmile: (s, a) => named(X.claimMilestone(s, int(a, 0, 1, 1_000_000), oneOf(a, 1, ['free', 'pass'] as const))),
  xskill: (s, a) => named(X.upgradeSkill(s, str(a, 0))),
  xforge: (s, a) => named(X.forgeGear(s, gearSlot(a, 0))),
  // ---- Trench Ops: Abyssal Crucible ----
  ocruciblesquad: (s, a) => named(Ar.setCrucibleSquad(s, oneOf(a, 0, ['attack', 'defense'] as const), formationArg(s, a, 1))),
  ocruciblerefresh: (s) => named(Ar.refreshTargets(s)),
  ocruciblepass: (s) => named(Ar.buyPass(s)),
  // A simulated challenger (0-2); fights against real commanders go through the ad_crucible_fight RPC.
  ocrucible: (s, a) => { const r = Ar.crucibleFight(s, Ar.botOpponent(s, int(a, 0, 0, 2)), taps(a, 1)); return r.ok ? { ok: true, won: r.won, name: `${r.delta}:${r.tokens}` } : no(r.reason); },
  ocrucibleshop: (s, a) => named(Ar.buyCrucibleShop(s, str(a, 0))),
  ocruciblepay: (s) => { Ar.payouts(s); return ok(); },
  // ---- Trench Ops: Deep-Core Dive ----
  odive: (s) => named(Dv.startDive(s)),
  odivesquad: (s, a) => named(Dv.setDiveSquad(s, formationArg(s, a, 0))),
  odivenode: (s, a) => { const r = Dv.enterNode(s, str(a, 0), taps(a, 1)); return r.ok ? { ok: true, won: r.won, name: r.kind } : no(r.reason); },
  odiverelic: (s, a) => named(Dv.pickRelic(s, str(a, 0))),
  odivevent: (s, a) => named(Dv.useVent(s, oneOf(a, 0, ['heal', 'revive'] as const), str(a, 1, true))),
  odivebox: (s, a) => { const r = Dv.blackbox(s, oneOf(a, 0, ['vault', 'strip'] as const)); return r.ok ? { ok: true, name: r.relic ?? (r.hurt ? 'hurt' : r.pearls ? `pearls:${r.pearls}` : '') } : no(r.reason); },
  odiveabandon: (s) => named(Dv.abandonDive(s)),
  odiveshop: (s, a) => named(Dv.buyDiveShop(s, str(a, 0))),
  // Sunken Freighter Escort (core/ops/freighterEscort.ts).
  ofrupgrade: (s, a) => { const r = Fr.upgradeManifest(s, oneOf(a, 0, ['voucher', 'crystals'] as const)); return r.ok ? { ok: true, name: `${r.tier}:${r.rose ? 1 : 0}` } : no(r.reason); },
  ofrsub: (s, a) => named(Fr.setEscortSub(s, str(a, 0))),
  ofrescort: (s, a) => named(Fr.setEscort(s, formationArg(s, a, 0))),
  ofrlaunch: (s) => { const r = Fr.launch(s); return r.ok ? { ok: true, name: r.id } : no(r.reason); },
  ofrbackup: (s, a) => named(Fr.simulatedBackup(s, str(a, 0), C.inCovenant(s) ? C.covMembers(s, A.totalPower(s)).map((m) => ({ name: m.name, power: m.power })) : [])),
  ofrradar: (s) => named(Fr.refreshRadar(s)),
  ofrraid: (s, a) => { const t = Fr.botRivals(s)[int(a, 0, 0, 3)]; const r = Fr.ambush(s, t, taps(a, 1)); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  ofrrevenge: (s, a) => { const r = Fr.revenge(s, str(a, 0), taps(a, 1)); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  // ---- Trench Ops: Sonar Salvage ----
  osonar: (s, a) => { const r = So.pulse(s, int(a, 0, 0, So.CELLS - 1)); return r.ok ? { ok: true, name: `${r.cell}:${r.ring}` } : no(r.reason); },
  oclaw: (s, a) => named(So.extract(s, int(a, 0, 0, So.CELLS - 1))),
  odescend: (s) => named(So.descend(s)),
  // ---- Trench Ops: Leviathan Trial ----
  // Mini-games: the run is replayed from its recorded inputs (core/minigames/*), then scored and rewarded.
  crewtrain: (s, a) => res(Cw.trainCrew(s, oneOf(a, 0, Cw.CREW_ROLES))),
  crewdemote: (s, a) => res(Cw.demoteCrew(s, oneOf(a, 0, Cw.CREW_ROLES))),
  crewsend: (s, a) => res(Cw.sendCrew(s, str(a, 0))),
  crewclaim: (s, a) => { const r = Cw.claimCrew(s, str(a, 0)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  crewreactor: (s, a) => { const r = Cw.fixReactor(s, str(a, 0), a[1]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  wrathstart: (s, a) => { const r = Wh.startSortie(s, oneOf(a, 0, ['striker', 'warden'] as const)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  wrathrun: (s, a) => { const r = Wh.runSortie(s, a[0]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  // Saved fleet formations: heroes must be recruited; sub counts are whole and sane (the composer clamps them to what is in port).
  formsave: (s, a) => {
    const slot = int(a, 0, 0, 2), heroes = Array.isArray(a[1]) ? (a[1] as unknown[]).filter((h): h is string => typeof h === 'string' && (s.heroes[h]?.stars ?? 0) > 0).slice(0, 3) : [];
    const q = squad(a, 2);
    (s.formations ??= [null, null, null])[slot] = { heroes, squad: q };
    return ok();
  },
  bcclaim: (s, a) => { const r = Bk.claimBc(s, int(a, 0, 0, Bk.BC_MILES.length - 1)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  navstart: (s, a) => { const r = Nv.startNav(s, int(a, 0, 1, Nv.NAV_TIERS)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  assaultstart: (s, a) => { const r = As.startAssault(s, int(a, 0, 1, As.AS_LEVELS)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  reactorstart: (s, a) => { const r = Rx.startReactor(s, int(a, 0, 1, Rx.RX_LEVELS)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  reactorrun: (s, a) => { const r = Rx.runReactor(s, int(a, 0, 1, Rx.RX_LEVELS), a[1]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  wreckstart: (s, a) => { const r = Wk.startWreck(s, int(a, 0, 1, Wk.WR_SITES)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  wreckrun: (s, a) => { const r = Wk.runWreck(s, int(a, 0, 1, Wk.WR_SITES), a[1]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  discstart: (s, a) => { const r = Dc.startDisc(s, oneOf(a, 0, ['shelf', 'twilight', 'midnight', 'hadal'] as const)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  discrun: (s, a) => { const r = Dc.runDisc(s, a[0]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  ruinsstart: (s, a) => { const r = Ru.startRuins(s, int(a, 0, 1, Ru.RU_SITES)); return r.ok ? { ok: true, run: r } : no(r.reason); },
  ruinsrun: (s, a) => { const r = Ru.runRuins(s, int(a, 0, 1, Ru.RU_SITES), a[1]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  assaultrun: (s, a) => { const r = As.runAssault(s, int(a, 0, 1, As.AS_LEVELS), a[1]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  navrun: (s, a) => { const r = Nv.runNav(s, int(a, 0, 1, Nv.NAV_TIERS), a[1]); return r.ok ? { ok: true, run: r } : no(r.reason); },
  otrial: (s, a) => { const r = Tr.fightTrial(s, taps(a, 0)); return r.ok ? { ok: true, won: true, name: String(r.damage) } : no(r.reason); },
  oblitz: (s) => { const r = Tr.quickBlitz(s); return r.ok ? { ok: true, name: String(r.damage) } : no(r.reason); },
  // ---- The Sunken Citadel: Relay Towers and the Command Panel ----
  citrelay: (s, a) => { const r = Cit.stormRelay(s, int(a, 0, 0, Cit.RELAY_TOWERS - 1), A.armyMods(s, A.bestHeroes(s))); return r.ok ? { ok: true, won: r.won } : no(r.reason ?? 'Cannot storm that tower'); },
  citdecree: (s, a) => loose(Cit.issueDecree(s, oneOf(a, 0, Object.keys(DECREES) as Decree[]))),
  cittitle: (s, a) => loose(Cit.appointTitle(s, oneOf(a, 0, Object.keys(TITLES) as TitleId[]), str(a, 1))),
  citspoils: (s, a) => loose(Cit.awardSpoils(s, str(a, 0))),
  crucible: (s, a) => { const r = A.crucibleFight(s, int(a, 0, 0, A.crucibleOpponents(s).length - 1)); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  // 'beast' is what clients cached before the Sea Monster rename still send.
  march: (s, a) => {
    const t = oneOf(a, 0, ['monster', 'beast', 'tile'] as const), type = t === 'beast' ? 'monster' : t;
    // A monster on the map is sent as "<monster>:<spawn>" (older clients send just the monster id).
    const [id, spawn] = type === 'monster' ? str(a, 1).split(':') : [str(a, 1)];
    // Trench Krakens are rallied (5-minute muster window, Goliath required).
    if (type === 'monster' && SEA_MONSTERS.find((m) => m.id === id)?.rally) return res(C.startRally(s, { type: 'monster', id }, squad(a, 2), heroes(s, a, 3), spawn));
    // a[4]: a veiled commander's go-ahead to shatter the Ghost Veil (only a march on The Sunken Citadel or a rival dome asks for it).
    return res(A.sendMarch(s, { type, id }, squad(a, 2), heroes(s, a, 3), spawn, a[4] === true));
  },
  overdrive: (s) => res(activateOverdrive(s)),
  gather: (s, a) => res(A.sendGather(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  recall: (s, a) => res(A.recallMarch(s, str(a, 0))),
  repair: (s, a) => res(A.startRepair(s, squad(a, 0))),
  instantrepair: (s, a) => res(A.instantRepair(s, squad(a, 0))),
  reportsread: (s) => { markReportsRead(s); return ok(); },
  covjoin: (s, a) => { const r = C.joinCovenant(s, str(a, 0)); Te.syncTerritory(s); return res(r); },
  covfound: (s, a) => { const r = C.foundCovenant(s, str(a, 0), str(a, 1)); Te.syncTerritory(s); return res(r); },
  covleave: (s) => { const r = C.leaveCovenant(s); Te.syncTerritory(s); return res(r); },
  // The Warlord's controls for the offline Covenant (server mode runs the same rules in server/src/social.ts).
  avatar: (s, a) => res(Av.setPortrait(s, str(a, 0))),
  covtitles: (s, a) => res(C.covSetTitles(s, titlesArg(a))),
  covnotice: (s, a) => res(C.covSetNotice(s, typeof a[0] === 'string' ? a[0].slice(0, 400) : '')),
  covperm: (s, a) => res(C.covSetPerm(s, str(a, 0), int(a, 1, 2, 5))),
  covlock: (s, a) => res(C.covSetLock(s, oneOf(a, 0, LOCK_IDS), a[1] === true)),
  covtier: (s, a) => res(C.covSetTier(s, str(a, 0), int(a, 1, 1, 4))),
  covbadge: (s, a) => res(C.covSetBadge(s, str(a, 0), oneOf(a, 1, BADGE_IDS), a[2] === true)),
  covremove: (s, a) => res(C.covRemove(s, str(a, 0))),
  covflag: (s, a) => res(C.covEquipFlag(s, int(a, 0, 1, 15))),
  covpick: (s, a) => res(C.covPickFlag(s, int(a, 0, 11, 15))),
  covrename: (s, a) => res(C.covRename(s, str(a, 0), str(a, 1))),
  covdisband: (s) => { const r = C.covDisband(s); Te.syncTerritory(s); return res(r); },
  // Covenant territory (core/territory.ts): structures, reserves, Accords, Tactical Pins, the Lure and its Hunt, the Covenant Shop.
  tbuild: (s, a) => res(Te.buildStructure(s, oneOf(a, 0, ['bastion', 'pylon', 'lure'] as const), int(a, 1, 0, GRID - 1), int(a, 2, 0, GRID - 1))),
  tdismantle: (s, a) => res(Te.dismantle(s, str(a, 0))),
  tcontrib: (s, a) => res(Te.contribute(s, oneOf(a, 0, ['alloy', 'isotope'] as const))),
  accord: (s, a) => res(Te.setAccord(s, str(a, 0), oneOf(a, 1, ACCORDS))),
  pindrop: (s, a) => res(Te.dropPin(s, oneOf(a, 0, PIN_KINDS), int(a, 1, 0, GRID - 1), int(a, 2, 0, GRID - 1), str(a, 3, true))),
  pinclear: (s, a) => res(Te.clearPin(s, str(a, 0))),
  lurefeed: (s, a) => res(Te.feedLure(s, int(a, 0, 1, 10000))),
  huntstart: (s) => res(Te.startHunt(s)),
  behemoth: (s, a) => res(Te.rallyBehemoth(s, squad(a, 0), heroes(s, a, 1))),
  tburn: (s, a) => res(Bc.burnBeacon(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  trepair: (s, a) => res(Bc.repairPylon(s, str(a, 0))),
  cvcclaim: (s, a) => { const r = Wr.claimCvc(s, int(a, 0, 0, 10)); return r.ok ? { ok: true } : no(r.reason); },
  svsclaim: (s, a) => { const r = Wr.claimSvs(s, oneOf(a, 0, ['d', 's'] as const), int(a, 1, 0, 10)); return r.ok ? { ok: true } : no(r.reason); },
  rallyhostile: (s, a) => res(Te.rallyHostile(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  hullaccel: (s, a) => finishTimers(s, res(Dd.accelerateRefit(s, str(a, 0)))),
  repairall: (s) => finishTimers(s, res(Dd.repairAll(s))),
  // Sent when the game opens: a return after 24 hours packs the Re-Supply Crate (runCommand stamps the activity).
  resupplycheck: () => ({ ok: true }),
  resupplyclaim: (s, a) => res(Cu.claimResupply(s, a[0] === true)),
  milestoneclaim: (s, a) => res(Cu.claimMilestone(s, str(a, 0))),
  sonargarrison: (s, a) => res(Sn.callGarrison(s, str(a, 0))),
  qmbuy: (s, a) => res(Te.qmBuy(s, str(a, 0))),
  assistall: (s) => { const r = C.assistAll(s, A.totalPower(s)); return r.ok ? ok(`${r.helped}:${Math.round((r.shavedMs ?? 0) / 1000)}`) : no(r.reason); },
  donate: (s, a) => res(C.donate(s, str(a, 0), str(a, 1))),
  covgift: (s, a) => res(claimGift(s, str(a, 0))),
  // The Dome's engagement loops (core/loops.ts).
  harvest: (s, a) => { const r = Lp.harvest(s, str(a, 0)); return r.ok ? { ok: true, gained: r.total } : no(r.reason); },
  spin: (s, a) => { const n = int(a, 0, 1, 10); if (n !== 1 && n !== 10) throw new BadArgs(); const r = Lp.spin(s, n, oneOf(a, 1, ['free', 'chips', 'crystals'] as const)); return r.ok ? { ok: true, picks: r.picks } : no(r.reason); },
  rmile: (s, a) => res(Lp.claimMile(s, int(a, 0, 0, Lp.ROULETTE_MILES.length - 1))),
  automode: (s, a) => res(Lp.setAutoMode(s, oneOf(a, 0, ['dredge', 'hunt'] as const))),
  autohaul: (s) => res(Lp.claimHaul(s)),
  packgift: (s, a) => res(Lp.claimPackGift(s, str(a, 0))),
  stockbuy: (s, a) => res(buyStock(s, int(a, 0, 0, STOCK_SLOTS - 1))),
  stockrefresh: (s) => res(refreshStock(s)),
  rallyjoin: (s, a) => res(C.joinRally(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  rallycancel: (s, a) => res(C.cancelRally(s, str(a, 0))),
  searchlight: (s, a) => res(A.useSearchlight(s, oneOf(a, 0, ['scan', 'sweep'] as const))),
  // Use one battery, or (from the Backpack) several of a kind in one go.
  usebattery: (s, a) => {
    const kind = a[0] === undefined ? 'pack' : oneOf(a, 0, ['cell', 'pack'] as const), n = a[1] === undefined ? 1 : int(a, 1, 1, 999);
    let r = A.useBattery(s, kind);
    for (let i = 1; i < n && r.ok; i++) { const more = A.useBattery(s, kind); if (!more.ok) break; r = more; }
    return res(r);
  },
  crystalrefill: (s) => res(A.crystalRefill(s)),
  inteldispatch: (s, a) => res(I.dispatchIntel(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  intelclaim: (s, a) => res(I.claimIntel(s, str(a, 0))),
  intelrefresh: (s) => res(I.forceRefresh(s)),
  intelseen: (s) => { I.markIntelSeen(s); return ok(); },
  // Hostile acts take a trailing `true` when a veiled commander has agreed to shatter the Ghost Veil.
  scout: (s, a) => res(V.scout(s, str(a, 0), a[1] === true)),
  raid: (s, a) => res(V.launchRaid(s, str(a, 0), squad(a, 1), hero(s, a, 2), a[3] === true)),
  // Raise a Ghost Veil from the inventory; `true` overwrites the timer of one that is already up.
  veiluse: (s, a) => res(useVeil(s, oneOf(a, 0, VEIL_TIERS), a[1] === true)),
  // Thermal Breach: put the burn out for Crystals, patch the hull for Abyssal Ore and Hydrothermal Gas, and
  // acknowledge the forced-teleport notice.
  extinguish: (s) => res(B.extinguish(s)),
  repairhull: (s) => res(B.repairHull(s)),
  breachack: (s) => res(B.ackBreachNotice(s)),
  // Random Teleport (item). The destination is rolled on the server, so the client waits for its answer.
  relocate: (s) => { const r = Cit.randomTeleport(s); return r.ok ? { ok: true, name: r.name, X: r.X, Y: r.Y } : no(r.reason ?? 'Cannot teleport'); },
  // Buy one teleport item with Crystals.
  tpbuy: (s, a) => { const r = Cit.buyTeleport(s, oneOf(a, 0, Cit.TELEPORT_KINDS)); return r.ok ? ok(r.name) : no(r.reason ?? 'Cannot buy that'); },
  intro: (s) => { s.introSeen = true; return ok(); },
  // Commander & Dome customization: names (3-18 characters), nameplate frames and Crystal-priced dome skins.
  rename: (s, a) => named(Pf.setCommanderName(s, a[0])),
  domename: (s, a) => named(Pf.setDomeName(s, a[0])),
  badgeequip: (s, a) => named(Pf.equipBadge(s, str(a, 0))),
  badgeunlock: (s, a) => named(Pf.unlockBadge(s, str(a, 0))),
  offerseen: (s, a) => { offerSeen(s, str(a, 0)); return ok(); },
  // ---- Dome Observation Vault ----
  vaultexpand: (s, a) => named(Vt.expand(s, oneOf(a, 0, ['drills', 'alloy'] as const))),
  vaultbuy: (s, a) => named(Vt.buy(s, str(a, 0))),
  vaultplace: (s, a) => named(Vt.place(s, int(a, 0, 0, 15), str(a, 1, true))),
  vaultpulse: (s, a) => {
    const id = str(a, 0);
    const m = C.covMembers(s, A.totalPower(s)).find((x) => x.id === id) ?? (s.sector?.domes ?? []).find((d) => d.id === id) ?? V.pvpTargets(s).find((t) => t.id === id);
    if (!m) return no('Pick a commander');
    return named(Vt.sendPulse(s, id));
  },
  // ---- 5-Day Trench Directive ----
  dirpod: (s, a) => { const r = Dr.claimPod(s, int(a, 0, 0, 2)); if (!r.ok) return no(r.reason); applyGrants(s, r.grants); return ok(); },
  dirsettle: (s) => { Dr.settleOffline(s); return ok(); },
  // ---- Commander Pressure Rig ----
  rigup: (s, a) => named(Rg.upgrade(s, oneOf(a, 0, RIG_SLOTS))),
  isoforge: (s, a) => named(Rg.forgeIsotope(s, oneOf(a, 0, ISOTOPE_KINDS))),
  isorefine: (s, a) => named(Rg.refineIsotope(s, int(a, 0, 1, 1e9))),
  isosock: (s, a) => named(Rg.socket(s, oneOf(a, 0, RIG_SLOTS), int(a, 1, 0, 2), a[2] === null || a[2] === '' ? null : int(a, 2, 1, 1e9))),
  // ---- Symbionts & Recon Probes ----
  symbond: (s, a) => named(Pb.bond(s, oneOf(a, 0, SYMBIONT_IDS))),
  symfeed: (s, a) => named(Pb.feed(s, oneOf(a, 0, SYMBIONT_IDS), int(a, 1, 1, 30))),
  symmutate: (s, a) => named(Pb.mutate(s, oneOf(a, 0, SYMBIONT_IDS))),
  symlink: (s, a) => named(Pb.link(s, a[0] === '' ? '' : oneOf(a, 0, SYMBIONT_IDS), oneOf(a, 1, ['squad', 'march'] as const))),
  sympulse: (s) => named(Pb.pulse(s)),
  // ---- Abyssal Pressure Storm defense (offline; online the server schedules and carries reinforcements) ----
  surgestart: (s, a) => { const r = Su.scheduleStorm(s, Number(a[0])); return r.ok ? { ok: true, name: String(r.startAt) } : no(r.reason); },
  surgehelp: (s, a) => {
    const m = C.covMembers(s, A.totalPower(s)).find((x) => x.id === str(a, 0));
    if (!m) return no('Pick a teammate');
    const r = Su.reinforce(s, m.id, m.name, oneOf(a, 1, ['sentinel', 'rally'] as const));
    return r.ok ? ok(m.name) : no(r.reason);
  },
  surgemilestone: (s, a) => named(((r) => (r.ok ? { ok: true as const } : r))(Su.claimMilestone(s, a[0] === 'c' ? 'c' : 'p', int(a, 1, 0, 9)))),
  surgeclaimall: (s) => named(((r) => (r.ok ? { ok: true as const } : r))(Su.claimAll(s))),
  skinunlock: (s, a) => named(Pf.unlockSkin(s, str(a, 0))),
  // Anti-bully: post a Guard Fleet on an allied or smaller dome, or strike an Abyssal Predator's dome.
  guard: (s, a) => res(Wd.sendGuard(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  strike: (s, a) => res(Wd.sendStrike(s, str(a, 0), squad(a, 1), heroes(s, a, 2))),
  // Owner tools: refused unless the save carries isDeveloperOwner (which only the server sets, online).
  enforcer: (s, a) => named(enforcerGrant(s, oneOf(a, 0, ENFORCER_ACTIONS))),
  enforcerclaim: (s, a) => named(enforcerClaim(s, str(a, 0))),
  block: (s, a) => { const id = str(a, 0); const b = (s.blocked ??= []); if (!b.includes(id)) b.push(id); if (b.length > 200) b.shift(); return ok(); },
  unblock: (s, a) => { const id = str(a, 0); s.blocked = (s.blocked ?? []).filter((x) => x !== id); return ok(); },
};

/** Offline-only commands: online, the game server runs these through their own calls (server/src/surge.ts). */
/** Commands the game server refuses (it runs them itself, or a live server decides them: the Trench is assigned by the server). */
export const ONLINE_BLOCKED = new Set(['surgestart', 'surgehelp', 'dirsettle', 'vaultpulse', 'settrench']);

/** Commands whose outcome depends on the seeded RNG; in server mode the client waits for the server's result. */
// `teleport` waits too: online, only the server knows where other commanders' domes stand.
// `rename` waits as well: only the server knows which names are taken.
export const RANDOM_COMMANDS = new Set(['spin', 'recruit', 'bounty', 'expfight', 'xfight', 'crucible', 'odivebox', 'citrelay', 'relocate', 'teleport', 'intelrefresh', 'rename']);

export function runCommand(s: GameState, cmd: Command): CommandResult {
  if (cmd && typeof cmd.t === 'string' && Object.prototype.hasOwnProperty.call(RETIRED_COMMANDS, cmd.t)) cmd = { ...cmd, t: RETIRED_COMMANDS[cmd.t] };
  if (!cmd || typeof cmd.t !== 'string' || !Object.prototype.hasOwnProperty.call(COMMANDS, cmd.t)) return no('Unknown command');
  const args = Array.isArray(cmd.a) ? cmd.a : [];
  try {
    // The Trench Directive scores what a command spends (BioTags, Manuals, Slurry, Hydro-Accelerators).
    Cu.noteActivity(s);
    const spent = Dr.spendSnap(s);
    const lock = LOCKED_BY[cmd.t], why = lock ? C.covLockCheck(s, lock) : null;
    if (why) return no(why);
    // Story gates hold on the server too: a Depths mode opens with its chapter, whatever the client shows.
    const gate = CHAPTER_GATE[cmd.t];
    if (gate && (s.quests?.chapter ?? 1) < gate) return no(`Opens in Chapter ${gate}`);
    const r = COMMANDS[cmd.t](s, args);
    advance(s, s.now);
    if (r.ok) Dr.noteSpend(s, spent);
    return r;
  } catch (e) {
    if (e instanceof BadArgs) return no('Invalid request');
    throw e;
  }
}

/** Squad helper for UI callers: clamp to troops at home and march capacity. */
export function sanitizeSquad(s: GameState, want: Partial<Record<TroopClass, number>>): Squad {
  const out = {} as Squad;
  for (const c of TROOP_CLASSES) out[c] = Math.max(0, Math.min(s.troops[c] ?? 0, Math.floor(Number(want[c]) || 0)));
  return out;
}
