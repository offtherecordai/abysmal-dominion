/**
 * Every player action that changes game state, in one table. The browser runs these locally for instant
 * feedback; the game server runs the *same* functions authoritatively. Arguments arrive as untrusted JSON,
 * so every handler validates types and ranges before touching state.
 */
import { BUILDINGS, type BuildingId } from '../data/buildings';
import type { EventId } from '../data/content';
import { SERVER_EVENTS } from '../data/content';
import { GEAR_SLOTS, LEGACY_GEAR_SLOT, type GearSlot } from '../data/heroes';
import { TROOP_CLASSES, type Squad, type TroopClass } from '../data/troops';
import { purchaseSoft } from '../monetization/store';
import { claimMail } from '../platform/liveops';
import * as A from './actions';
import * as I from './intel';
import { validName } from './moderation';
import { enhanceGear, isRecruited, levelUp, masterGear, recruit, skillUp, starUp, type RecruitResult } from './heroes';
import * as P from './progress';
import * as V from './pvp';
import type { GameState } from './state';
import { advance } from './tick';

export interface Command { t: string; a?: unknown[] }
export interface CommandResult { ok: boolean; reason?: string; won?: boolean; recruits?: RecruitSummary[]; name?: string }
export interface RecruitSummary { name: string; rarity: RecruitResult['rarity']; dup: boolean; shards: number; pity: boolean; sprite: string }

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
    const n = v[c];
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

const ok = (msg?: string): CommandResult => ({ ok: true, name: msg });
const no = (reason: string): CommandResult => ({ ok: false, reason });
const res = (r: A.ActionResult): CommandResult => (r.ok ? { ok: true } : { ok: false, reason: r.reason });
const bool = (b: boolean, reason: string): CommandResult => (b ? { ok: true } : no(reason));
const finishTimers = (s: GameState, r: CommandResult) => { advance(s, s.now + 1); return r; };

const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[];
const EVENT_IDS = SERVER_EVENTS.map((e) => e.id) as EventId[];

// Chapter quests that measure power need the full power formula (registered here so client and server agree).
P.registerPowerFn(A.totalPower);

type Handler = (s: GameState, a: unknown[]) => CommandResult;

export const COMMANDS: Record<string, Handler> = {
  build: (s, a) => res(A.startBuild(s, str(a, 0))),
  buildnew: (s, a) => res(A.startBuild(s, str(a, 0), oneOf(a, 1, BUILDING_IDS))),
  research: (s, a) => res(A.startResearch(s, str(a, 0))),
  train: (s, a) => res(A.startTraining(s, oneOf(a, 0, TROOP_CLASSES), int(a, 1, 1, 100_000))),
  heal: (s) => res(A.healWounded(s)),
  speedup: (s, a) => finishTimers(s, res(A.useSpeedup(s, str(a, 0), int(a, 1, 1, 1_000_000)))),
  gemfinish: (s, a) => finishTimers(s, res(A.finishWithGems(s, str(a, 0)))),
  freefinish: (s, a) => finishTimers(s, res(A.freeFinish(s, str(a, 0)))),
  help: (s, a) => res(A.requestHelp(s, str(a, 0))),
  buy: (s, a) => { const r = purchaseSoft(s, str(a, 0)); return r.ok ? ok(r.name) : no(r.reason); },
  claimcard: (s, a) => res(A.claimCard(s, oneOf(a, 0, ['basic', 'elite'] as const))),
  passclaim: (s, a) => res(A.claimPassReward(s, int(a, 0, 1, 1000), oneOf(a, 1, ['free', 'premium'] as const))),
  equipskin: (s, a) => res(A.equipSkin(s, str(a, 0))),
  recruit: (s, a) => {
    const key = oneOf(a, 0, ['silver', 'gold'] as const), n = int(a, 1, 1, 10);
    const recruits: RecruitSummary[] = [];
    for (let i = 0; i < n; i++) {
      const r = recruit(s, key);
      if (!r) break;
      recruits.push({ name: r.hero.name, rarity: r.rarity, dup: r.duplicate, shards: r.shards, pity: r.pity, sprite: r.hero.sprite });
    }
    return recruits.length ? { ok: true, recruits } : no(`No ${key} keys`);
  },
  beaconfree: (s) => bool(P.claimBeaconFree(s), 'Nothing to claim'),
  herostar: (s, a) => bool(starUp(s, str(a, 0)), 'Not enough shards'),
  herolevel: (s, a) => bool(levelUp(s, str(a, 0)), 'Cannot level up'),
  skillup: (s, a) => bool(skillUp(s, str(a, 0), int(a, 1, 0, 1) as 0 | 1), 'Cannot upgrade skill'),
  // Enhancement: +1 level per step (an empty slot is forged first), up to 10 steps per command.
  gear: (s, a) => { const n = a[2] === undefined ? 1 : int(a, 2, 1, 10); const d = enhanceGear(s, str(a, 0), gearSlot(a, 1), n); return d ? ok(`+${d}`) : no('Not enough Orichalcum (or already +100)'); },
  // Mastery: reforge a star with Essence Stones.
  gearstar: (s, a) => { const r = masterGear(s, str(a, 0), gearSlot(a, 1)); return r ? no(r) : ok(); },
  claimquest: (s, a) => bool(P.claimQuest(s, str(a, 0)), 'Quest not complete'),
  chapterchest: (s) => bool(P.claimChapterChest(s), 'Chapter not complete'),
  claimmail: (s, a) => bool(claimMail(s, str(a, 0)), 'Mail unavailable'),
  claimdaily: (s, a) => bool(P.claimDaily(s, str(a, 0)), 'Not complete'),
  dailymilestone: (s, a) => bool(P.claimDailyMilestone(s, int(a, 0, 0, 20)), 'Not enough activity'),
  claimlogin: (s) => bool(!!P.claimLogin(s), 'Already claimed today'),
  supply: (s) => bool(P.claimSupplyChest(s), 'Supply drop not ready'),
  eventclaim: (s, a) => bool(P.claimEventTier(s, oneOf(a, 0, EVENT_IDS), int(a, 1, 0, 50)), 'Tier not reached'),
  bounty: (s, a) => { const r = A.doBounty(s, str(a, 0)); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  expfight: (s) => { const r = A.expeditionBattle(s); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  claimidle: (s) => { A.claimIdle(s); return ok(); },
  arena: (s, a) => { const r = A.arenaFight(s, int(a, 0, 0, A.arenaOpponents(s).length - 1)); return r.ok ? { ok: true, won: r.won } : no(r.reason); },
  // 'beast' is what clients cached before the Sea Monster rename still send.
  march: (s, a) => { const t = oneOf(a, 0, ['monster', 'beast', 'tile'] as const); return res(A.sendMarch(s, { type: t === 'beast' ? 'monster' : t, id: str(a, 1) }, squad(a, 2), hero(s, a, 3))); },
  searchlight: (s, a) => res(A.useSearchlight(s, oneOf(a, 0, ['scan', 'sweep'] as const))),
  usebattery: (s, a) => res(A.useBattery(s, a[0] === undefined ? 'pack' : oneOf(a, 0, ['cell', 'pack'] as const))),
  crystalrefill: (s) => res(A.crystalRefill(s)),
  inteldispatch: (s, a) => res(I.dispatchIntel(s, str(a, 0), squad(a, 1), hero(s, a, 2))),
  intelclaim: (s, a) => res(I.claimIntel(s, str(a, 0))),
  intelrefresh: (s) => res(I.forceRefresh(s)),
  intelseen: (s) => { I.markIntelSeen(s); return ok(); },
  scout: (s, a) => res(V.scout(s, str(a, 0))),
  raid: (s, a) => res(V.launchRaid(s, str(a, 0), squad(a, 1), hero(s, a, 2))),
  relocate: (s, a) => res(V.relocate(s, str(a, 0, true) || undefined)),
  intro: (s) => { s.introSeen = true; return ok(); },
  rename: (s, a) => { const v = validName(a[0], 3, 16); if (!v.ok) return no(v.reason); s.commander = v.value; return ok(v.value); },
  block: (s, a) => { const id = str(a, 0); const b = (s.blocked ??= []); if (!b.includes(id)) b.push(id); if (b.length > 200) b.shift(); return ok(); },
  unblock: (s, a) => { const id = str(a, 0); s.blocked = (s.blocked ?? []).filter((x) => x !== id); return ok(); },
};

/** Commands whose outcome depends on the seeded RNG; in server mode the client waits for the server's result. */
export const RANDOM_COMMANDS = new Set(['recruit', 'bounty', 'expfight', 'arena', 'relocate', 'intelrefresh']);

export function runCommand(s: GameState, cmd: Command): CommandResult {
  if (!cmd || typeof cmd.t !== 'string' || !Object.prototype.hasOwnProperty.call(COMMANDS, cmd.t)) return no('Unknown command');
  const args = Array.isArray(cmd.a) ? cmd.a : [];
  try {
    const r = COMMANDS[cmd.t](s, args);
    advance(s, s.now);
    return r;
  } catch (e) {
    if (e instanceof BadArgs) return no('Invalid request');
    throw e;
  }
}

/** Squad helper for UI callers: clamp to troops at home and march capacity. */
export function sanitizeSquad(s: GameState, want: Partial<Record<TroopClass, number>>): Squad {
  const out = {} as Squad;
  for (const c of TROOP_CLASSES) out[c] = Math.max(0, Math.min(s.troops[c], Math.floor(Number(want[c]) || 0)));
  return out;
}
