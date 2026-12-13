/**
 * Sub-Level Push rules: the 5-hero formation, building the squad for the battle engine (core/expsim.ts),
 * fighting stages, the Idle Salvage Pod, Fast Salvage, Depth Milestones, Sortie Skills and Blueprint forging.
 *
 * The browser and the game server run these same functions, so every change goes through core/commands.ts.
 */
import { squadCompanion } from './systems/benthicProbes';
import {
  EXP_SKILL_COST, EXP_SKILL_MAX, FAST_SALVAGE_CRYSTALS, FAST_SALVAGE_HOURS, FORGE_BLUEPRINTS, MILESTONE_EVERY, QUICK_RATIO, SALVAGE_CAP_HOURS,
  UPGRADE_HINT_LOSSES, expSkillOf, forgeLevel, isBossStage, milestone, passivePct, salvagePerMinute, stageDef, ultPct, type StageDef,
} from '../data/sublevel';
import { HEROES, HERO_BY_ID, type GearSlot } from '../data/heroes';
import { RESOURCE_IDS, type ResourceBag } from '../data/resources';
import { TROOPS, TROOP_TIERS } from '../data/troops';
import type { Grant } from '../monetization/catalog';
import { armyMods } from './actions';
import { troopTier } from './economy';
import { ExpBattle, battleSeed, sidePower, type Tap, type UnitSpec } from './expsim';
import { applyGrants } from './grants';
import { ARMORY_MAX, heroBonus, heroPower, heroStats, isRecruited } from './heroes';
import { passXp } from './progress';
import { maybeTrigger } from '../monetization/offers';
import { dayIndex, log, uid, type GameState } from './state';
import { SLOTS, exp, type SalvageLoot } from './expstate';

export { SLOTS, exp, newSublevel, normalizeSublevel, openGearChest, type SublevelState, type SalvageLoot } from './expstate';
const MIN = 60_000;
const emptyLoot = (): SalvageLoot => ({ heroXp: 0, expManuals: 0, blueprints: 0, bag: {} });

// ---------------- Formation ----------------
const recruited = (s: GameState) => HEROES.filter((h) => isRecruited(s.heroes[h.id]));
const FRONT_CLASSES = new Set(['ironclad', 'rally']);
/** The strongest five, tanks and Goliaths to the front. */
export function autoFormation(s: GameState): string[] {
  const best = recruited(s).sort((a, b) => heroPower(s.heroes[b.id]) - heroPower(s.heroes[a.id])).slice(0, SLOTS);
  const front = best.filter((h) => FRONT_CLASSES.has(h.specialty)).slice(0, 2);
  // The backline holds three: anyone past that stands in front.
  for (const h of best) if (front.length < 2 && !front.includes(h) && best.length - front.length > 3) front.push(h);
  const back = best.filter((h) => !front.includes(h));
  const out = ['', '', '', '', ''];
  front.forEach((h, i) => { out[i] = h.id; });
  back.slice(0, 3).forEach((h, i) => { out[2 + i] = h.id; });
  return out;
}
/** The formation that fights: the saved one (heroes still recruited), else the automatic one. */
export function formation(s: GameState): string[] {
  const saved = exp(s).heroes.map((id) => (id && isRecruited(s.heroes[id]) ? id : ''));
  return saved.some(Boolean) ? saved : autoFormation(s);
}
export function setFormation(s: GameState, slots: string[]): { ok: true } | { ok: false; reason: string } {
  if (slots.length > SLOTS) return { ok: false, reason: 'Five slots only' };
  const out = Array.from({ length: SLOTS }, (_, i) => slots[i] ?? '');
  const ids = out.filter(Boolean);
  if (new Set(ids).size !== ids.length) return { ok: false, reason: 'A hero can only fill one slot' };
  if (ids.some((id) => !isRecruited(s.heroes[id]))) return { ok: false, reason: 'Recruit that hero first' };
  exp(s).heroes = out;
  return { ok: true };
}

// ---------------- Squad → battle units ----------------
export const skillLevel = (s: GameState, id: string) => Math.max(1, Math.min(EXP_SKILL_MAX, exp(s).skills[id] ?? 1));
/** Escort subs a hero leads into a stage: from your docked troops of its class, more as the hero levels. */
export const escortCap = (level: number) => 12 + level * 3;

export function heroUnit(s: GameState, id: string, slot: number): UnitSpec | null {
  const h = s.heroes[id], def = HERO_BY_ID[id];
  if (!def || !isRecruited(h)) return null;
  const hs = heroStats(h), m = armyMods(s, []);
  const xp = hs.gear.sublevel + hs.rankSortie;
  const tierMult = TROOP_TIERS.find((t) => t.tier === troopTier(s).tier)?.statMult ?? 1;
  const cls = def.specialty, troop = TROOPS[cls];
  const n = Math.max(0, Math.min(s.troops[cls] ?? 0, escortCap(h.level)));
  const cp = m.classPct?.[cls] ?? { attack: 0, defense: 0, hp: 0 };
  const hpPct = 1 + (m.hpPct + xp + hs.specialty.hp + cp.hp) / 100, atkPct = 1 + (m.attackPct + hs.gear.attack + xp + hs.specialty.attack + cp.attack) / 100;
  const defPct = 1 + (m.defensePct + hs.gear.armor + xp + hs.specialty.defense + cp.defense) / 100;
  const maxHp = Math.round(((520 + hs.defense * 12 + hs.attack * 4) + n * troop.hp * tierMult * 0.6) * hpPct);
  const atk = Math.round((hs.attack + n * troop.attack * tierMult * 0.1) * atkPct);
  const dfn = Math.round((hs.defense * 0.6 + troop.defense * tierMult * 1.5) * defPct);
  const lvl = skillLevel(s, id), sk = expSkillOf(id);
  return {
    side: 'a', slot, id, name: def.name, cls, sprite: def.sprite ?? `heroes/${id}.webp`, maxHp, atk, def: dfn, rarity: def.rarity,
    escort: { cls, n },
    ult: { kind: sk.ult.kind, pct: ultPct(sk.ult.kind, lvl, def.rarity), name: sk.ult.name },
    passive: { kind: sk.passive.kind, pct: passivePct(sk.passive.kind, lvl, def.rarity), name: sk.passive.name },
  };
}
export function squadUnits(s: GameState, slots = formation(s)): UnitSpec[] {
  const out = slots.map((id, slot) => (id ? heroUnit(s, id, slot) : null)).filter((u): u is UnitSpec => !!u);
  // The linked Symbiont fights beside the squad (it rides on the first hero's spec).
  const comp = squadCompanion(s);
  if (comp && out[0]) out[0] = { ...out[0], companion: comp };
  return out;
}
export function enemyUnits(st: StageDef): UnitSpec[] {
  return st.enemies.map((e) => ({ side: 'e', slot: e.slot, id: e.sprite, name: e.name, cls: e.cls, sprite: e.sprite, maxHp: e.hp, atk: e.atk, def: e.def, boss: e.boss }));
}
export const squadPower = (s: GameState, slots = formation(s)) => sidePower(squadUnits(s, slots));
/**
 * The stage's recommended power. Heroes bring Ultimates and the monsters do not, so a squad wins at well under the
 * monsters' raw power: the recommendation is scaled to where a squad of that power usually wins.
 */
export const RECOMMENDED_SHARE = 0.6;
export const stagePower = (g: number) => Math.round(sidePower(enemyUnits(stageDef(g))) * RECOMMENDED_SHARE);
/**
 * The recommendation is set for a squad of three or more. Fewer heroes bring fewer Ultimates and face four or more
 * monsters, so the same power wins far less often (a pair at 100% of the raw figure almost never wins): scale it up.
 */
export const SMALL_SQUAD = [1.8, 1.8, 1.35] as const;
export const squadScale = (heroes: number) => (heroes >= 3 ? 1 : SMALL_SQUAD[Math.max(0, heroes)]);
/** The power this squad (or draft) should have for stage `g`: what the stage card and Quick Battle use. */
export const recommended = (s: GameState, g: number, slots = formation(s)) => Math.round(stagePower(g) * squadScale(squadUnits(s, slots).length));
/**
 * The squad's real odds at stage `g`: the same battle the game runs, played out on a dozen other seeds. Power alone
 * misses counters, Leviathan traits and squad size, so this is what the stage card shows as the chance to win.
 */
export const ODDS_RUNS = 12;
const oddsCache = new Map<string, number>();
export function winChance(s: GameState, g: number, slots = formation(s)): number {
  const units = squadUnits(s, slots);
  if (!units.length) return 0;
  const key = `${g}|${JSON.stringify(units)}`;
  const hit = oddsCache.get(key);
  if (hit != null) return hit;
  const foes = enemyUnits(stageDef(g));
  let won = 0;
  for (let k = 0; k < ODDS_RUNS; k++) if (new ExpBattle([...units, ...foes], 0x5eed + k * 7919 + g * 31, {}).finish().won) won++;
  const p = won / ODDS_RUNS;
  if (oddsCache.size > 200) oddsCache.clear();
  oddsCache.set(key, p);
  return p;
}
export const canQuick = (s: GameState, g: number) => g <= exp(s).stage + 1 && squadPower(s) >= recommended(s, g) * QUICK_RATIO;

/** Everything the battle needs, built the same way in the browser and on the server. */
export function battleFor(s: GameState, g: number, opts: { manual?: boolean; taps?: Tap[] } = {}): ExpBattle {
  return new ExpBattle([...squadUnits(s), ...enemyUnits(stageDef(g))], battleSeed(g, exp(s).tries), opts);
}

// ---------------- Fighting ----------------
export interface FightResult { ok: true; won: boolean; g: number; first: boolean; grants: Grant[]; ticks: number; timeout: boolean }
export function fightStage(s: GameState, g: number, opts: { manual?: boolean; taps?: Tap[]; quick?: boolean } = {}): FightResult | { ok: false; reason: string } {
  const e = exp(s);
  if (!Number.isInteger(g) || g < 1 || g > e.stage + 1) return { ok: false, reason: 'Clear the stages before this one first' };
  if (!squadUnits(s).length) return { ok: false, reason: 'Put at least one hero in your squad' };
  if (opts.quick && !canQuick(s, g)) return { ok: false, reason: `Quick Battle opens at ${Math.round(QUICK_RATIO * 100)}% of the recommended power` };
  const b = battleFor(s, g, opts.quick ? {} : { manual: opts.manual, taps: opts.taps });
  const r = b.finish();
  e.tries++;
  if (r.won) s.stats.depthsWins = (s.stats.depthsWins ?? 0) + 1; // daily: Clear 2 Depths Battles
  const first = r.won && g === e.stage + 1;
  const st = stageDef(g);
  let grants: Grant[] = [];
  if (first) {
    bankSalvage(s);
    e.stage = g;
    grants = st.firstClear;
    applyGrants(s, grants);
    passXp(s, st.kind === 'boss' ? 40 : st.kind === 'guard' ? 25 : 12);
    e.lost = { g: 0, n: 0 };
    log(s, `Sub-Level Push ${st.label} cleared${st.kind === 'boss' ? `: ${st.name} defeated!` : '.'}`);
    if (st.kind === 'boss') maybeTrigger(s, 'leviathan_down', {});
  } else if (!r.won && g === e.stage + 1) {
    e.lost = e.lost.g === g ? { g, n: e.lost.n + 1 } : { g, n: 1 };
    // A 2-hour Squad Boost Pack (Hero XP, BioTags, Rig Plating) after a lost Depths push: offered quietly on the rail, never a pop-up.
    maybeTrigger(s, 'depths_lost', {});
  }
  return { ok: true, won: r.won, g, first, grants, ticks: r.ticks, timeout: r.timeout };
}
/** Lost the next boss node twice in a row: show ways to grow stronger (never a lock). */
/** Heroes fielded in the Depths squad, and recruited heroes left on the bench (for the guard-stage hint). */
export function squadGap(s: GameState): { fielded: number; bench: number } {
  const f = formation(s).filter(Boolean), fielded = f.length;
  const recruited = Object.values(s.heroes).filter((h) => h && h.stars > 0).length;
  return { fielded, bench: Math.max(0, Math.min(5, recruited) - fielded) };
}
/** Before a guard or boss with fewer than three heroes fielded: the wall is a squad-size wall, not a level wall. */
export const showSquadHint = (s: GameState) => { const g = exp(s).stage + 1; return (isBossStage(g) || stageDef(g).kind !== 'normal') && squadGap(s).fielded < 3; };
export const showUpgradeHint = (s: GameState) => { const e = exp(s); return isBossStage(e.stage + 1) && e.lost.g === e.stage + 1 && e.lost.n >= UPGRADE_HINT_LOSSES; };

// ---------------- Idle Salvage Pod ----------------
const capMinutes = SALVAGE_CAP_HOURS * 60;
/** Salvage boost from Salvage-type hero skills in the squad (the first slot in full, the rest half). */
/** The pod's BioTags: about one rare BioTag every 6 hours at the first stage, a little more for each stage deeper. */
export const salvageTagsPerMinute = (g: number) => (1 + Math.max(0, g - 1) / 25) / 360;
export const salvageMult = (s: GameState) => 1 + formation(s).filter(Boolean).reduce((a, id, i) => a + heroBonus(s.heroes[id], 'salvage') * (i === 0 ? 1 : 0.5), 0) / 100;

function accrue(s: GameState, minutes: number, into: SalvageLoot) {
  const r = salvagePerMinute(exp(s).stage), k = minutes * salvageMult(s);
  into.heroXp += r.heroXp * k; into.expManuals += r.expManuals * k; into.blueprints += r.blueprints * k;
  into.tags = (into.tags ?? 0) + salvageTagsPerMinute(exp(s).stage) * k;
  for (const id of RESOURCE_IDS) into.bag[id] = (into.bag[id] ?? 0) + (r.bag[id] ?? 0) * k;
  return into;
}
/** What the pod holds now, the minutes counted, and when it is full. */
export function salvage(s: GameState): { loot: SalvageLoot; minutes: number; full: boolean; fullAt: number } {
  const e = exp(s);
  const room = Math.max(0, capMinutes - e.bank.minutes);
  const mins = e.stage > 0 ? Math.max(0, Math.min(room, (s.now - e.idleSince) / MIN)) : 0;
  const loot = accrue(s, mins, { ...e.bank.loot, bag: { ...e.bank.loot.bag } });
  const total = e.bank.minutes + mins;
  return { loot, minutes: total, full: total >= capMinutes - 1e-6, fullAt: e.idleSince + room * MIN };
}
/** A new deepest stage raises the yield: what the pod already earned stays in it at the old rate. */
function bankSalvage(s: GameState) {
  const e = exp(s);
  if (e.stage <= 0) { e.idleSince = s.now; return; }
  const cur = salvage(s);
  e.bank = { minutes: cur.minutes, loot: cur.loot };
  e.idleSince = s.now;
}
export const salvageGrants = (l: SalvageLoot): Grant[] => {
  const out: Grant[] = [];
  const bag: ResourceBag = {};
  for (const id of RESOURCE_IDS) { const n = Math.floor(l.bag[id] ?? 0); if (n > 0) bag[id] = n; }
  if (Object.keys(bag).length) out.push({ type: 'resources', bag });
  if (Math.floor(l.heroXp) > 0) out.push({ type: 'combatManuals', amount: Math.floor(l.heroXp) });
  if (Math.floor(l.expManuals) > 0) out.push({ type: 'expManuals', amount: Math.floor(l.expManuals) });
  if (Math.floor(l.blueprints) > 0) out.push({ type: 'blueprints', amount: Math.floor(l.blueprints) });
  if (Math.floor(l.tags ?? 0) > 0) out.push({ type: 'blankTags', rarity: 'rare', amount: Math.floor(l.tags ?? 0) });
  return out;
};
export function claimSalvage(s: GameState): Grant[] {
  const e = exp(s);
  const grants = salvageGrants(salvage(s).loot);
  applyGrants(s, grants);
  if (grants.length) s.stats.salvageClaims = (s.stats.salvageClaims ?? 0) + 1;
  e.bank = { minutes: 0, loot: emptyLoot() };
  e.idleSince = s.now;
  return grants;
}
/** Fast Salvage today: free ones left and the Crystal price of the next one (null when today's are used up). */
export function fastSalvageInfo(s: GameState): { used: number; free: boolean; crystals: number | null } {
  const e = exp(s), used = e.fast.day === dayIndex(s.now) ? e.fast.count : 0;
  return { used, free: used === 0, crystals: used === 0 ? 0 : FAST_SALVAGE_CRYSTALS[used - 1] ?? null };
}
/** What a Fast Salvage gives right now. */
export const fastSalvageGrants = (s: GameState) => salvageGrants(accrue(s, FAST_SALVAGE_HOURS * 60, emptyLoot()));
export function fastSalvage(s: GameState): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const e = exp(s);
  if (e.stage <= 0) return { ok: false, reason: 'Clear stage 1-1 to start salvaging' };
  const info = fastSalvageInfo(s);
  if (info.crystals === null) return { ok: false, reason: 'No Fast Salvage left today' };
  if (info.crystals > 0 && s.crystals < info.crystals) return { ok: false, reason: 'Not enough Crystals' };
  s.crystals -= info.crystals;
  e.fast = { day: dayIndex(s.now), count: info.used + 1 };
  const grants = salvageGrants(accrue(s, FAST_SALVAGE_HOURS * 60, emptyLoot()));
  applyGrants(s, grants);
  s.stats.salvageClaims = (s.stats.salvageClaims ?? 0) + 1;
  return { ok: true, grants };
}

// ---------------- Depth Milestones ----------------
export function claimMilestone(s: GameState, g: number, track: 'free' | 'pass'): { ok: true; grants: Grant[] } | { ok: false; reason: string } {
  const e = exp(s);
  if (!Number.isInteger(g) || g < MILESTONE_EVERY || g % MILESTONE_EVERY !== 0) return { ok: false, reason: 'No milestone there' };
  if (e.stage < g) return { ok: false, reason: 'Clear that stage first' };
  if (track === 'pass' && !e.pass) return { ok: false, reason: 'Needs the Deep-Sea Pass' };
  const list = e.miles[track];
  if (list.includes(g)) return { ok: false, reason: 'Already claimed' };
  const m = milestone(g);
  const grants = track === 'free' ? m.free : m.pass;
  applyGrants(s, grants);
  list.push(g);
  return { ok: true, grants };
}
/** Milestones reached but not yet claimed (on the tracks the player has). */
export function unclaimedMilestones(s: GameState): number {
  const e = exp(s);
  let n = 0;
  for (let g = MILESTONE_EVERY; g <= e.stage; g += MILESTONE_EVERY) {
    if (!e.miles.free.includes(g)) n++;
    if (e.pass && !e.miles.pass.includes(g)) n++;
  }
  return n;
}

// ---------------- Sortie Skills & Blueprints ----------------
export function upgradeSkill(s: GameState, heroId: string): { ok: true } | { ok: false; reason: string } {
  if (!isRecruited(s.heroes[heroId]) || !HERO_BY_ID[heroId]) return { ok: false, reason: 'Recruit that hero first' };
  const e = exp(s), lvl = skillLevel(s, heroId);
  if (lvl >= EXP_SKILL_MAX) return { ok: false, reason: 'Already at max level' };
  const cost = EXP_SKILL_COST[lvl];
  if (e.manuals < cost) return { ok: false, reason: `Need ${cost} Sortie Manuals` };
  e.manuals -= cost;
  e.skills[heroId] = lvl + 1;
  return { ok: true };
}
export function forgeGear(s: GameState, slot: GearSlot): { ok: true; level: number } | { ok: false; reason: string } {
  const e = exp(s);
  if (e.blueprints < FORGE_BLUEPRINTS) return { ok: false, reason: `Need ${FORGE_BLUEPRINTS} Gear Blueprints` };
  if (s.armory.length >= ARMORY_MAX) return { ok: false, reason: 'The Armory is full' };
  e.blueprints -= FORGE_BLUEPRINTS;
  const level = forgeLevel(e.stage);
  s.armory.push({ id: uid('gear'), slot, level, stars: 0 });
  return { ok: true, level };
}
