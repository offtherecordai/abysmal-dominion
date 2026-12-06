/**
 * The Sub-Level Push battle: five heroes (each with an escort squad) against up to five monsters, in real time.
 *
 * Deterministic: the same squad, stage, seed and taps always give the same fight, tick for tick. The browser plays
 * it live on the battle canvas (ui/expbattle.ts) while the player watches or taps Ultimates; the game server then
 * runs it again with the same inputs to decide the result and the rewards.
 */
import { ATTACK_INTERVAL, BEATS, COUNTER_PCT, GOLIATH_BOSS_PCT, MAX_TICKS, TICKS_PER_SECOND, type PassiveKind, type UltKind } from '../data/sublevel';
import type { TroopClass } from '../data/troops';

export interface UnitSpec {
  side: 'a' | 'e';
  /** 0-1 frontline, 2-4 backline. */
  slot: number;
  /** Hero id, or the monster's sprite key. */
  id: string;
  name: string;
  cls: TroopClass;
  sprite: string;
  maxHp: number; atk: number; def: number;
  boss?: 'guard' | 'boss';
  rarity?: 'rare' | 'epic' | 'mythic';
  /** The hero's escort squad (drawn beside the hero; its strength is already in the stats). */
  escort?: { cls: TroopClass; n: number };
  ult?: { kind: UltKind; pct: number; name: string };
  passive?: { kind: PassiveKind; pct: number; name: string };
  /** Start below full hull / with some energy (the Deep-Core Dive carries both between fights). */
  hp0?: number; energy0?: number;
  /** Run-only boosts (Dive relics): % damage, crit chance, crit damage, healing received, damage reflected. */
  dmgPct?: number; critPct?: number; critDmgPct?: number; healPct?: number; thornsPct?: number;
  /** Extra damage taken from a troop class (the Dreadnought's plates crack under Spearhead fire). */
  takenBy?: Partial<Record<TroopClass, number>>;
  /** A Leviathan Trial boss's signature mechanic. */
  mech?: 'kraken' | 'dreadnought' | 'angler';
  /** The squad's linked Symbiont (core/systems/benthicProbes.ts) and its strength multiplier. */
  companion?: { kind: 'eel' | 'nautilus' | 'mantis' | 'larva'; k: number };
}

export interface Unit extends UnitSpec {
  i: number;
  hp: number; shield: number; energy: number;
  /** Ticks until the next attack. */
  cd: number;
  stunUntil: number; rallyUntil: number; rallyPct: number;
  alive: boolean;
}

export type BattleEvent =
  | { k: 'hit'; a: number; t: number; dmg: number; crit: boolean; adv: -1 | 0 | 1; shield: number }
  | { k: 'ult'; a: number; kind: UltKind | 'slam'; t: number[] }
  | { k: 'dmg'; a: number; t: number; dmg: number; crit: boolean; adv: -1 | 0 | 1; shield: number; src: UltKind | 'slam' | 'thorns' }
  | { k: 'heal'; t: number; amt: number }
  | { k: 'shield'; t: number; amt: number }
  | { k: 'stun'; t: number; ticks: number }
  | { k: 'rally'; t: number; pct: number }
  | { k: 'die'; u: number }
  /** Trial boss mechanics: tentacles stun the frontline, the blinding pulse drains backline energy. Countered when an AoE / shield answered it. */
  | { k: 'mech'; a: number; kind: 'tentacles' | 'blind'; t: number[]; countered: boolean }
  | { k: 'end'; won: boolean; timeout: boolean };

/** A tap on an Ultimate in Manual mode: [the tick it lands on, the ally's unit index]. */
export type Tap = [number, number];

function mulberry(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CRIT_CHANCE = 0.08, CRIT_MULT = 1.6;
const ENERGY_PER_ATTACK = 14, ENERGY_PER_HIT = 80;
const STUN_TICKS = 25, RALLY_TICKS = 60, REGEN_EVERY = 30;

export class ExpBattle {
  readonly units: Unit[];
  tick = 0;
  done = false;
  won = false;
  timeout = false;
  /** Manual mode: allied Ultimates fire only when tapped. */
  readonly manual: boolean;
  /** Every tap that fired or is waiting, for the server to replay. */
  readonly taps: Tap[] = [];
  private pending = new Set<number>();
  /** Score attack (Leviathan Trial): the boss cannot die; the fight runs to the timer or a wipe. */
  readonly score: boolean;
  /** Damage your squad has dealt (hull plus shields). */
  dealt = 0;
  /** Last tick an AoE Ultimate went off (it clears the Kraken's tentacles). */
  private lastAoe = -1e9;
  private replay: Map<number, number[]>;
  private rnd: () => number;

  constructor(specs: UnitSpec[], seed: number, opts: { manual?: boolean; taps?: Tap[]; score?: boolean } = {}) {
    const ordered = [...specs.filter((u) => u.side === 'a').sort((x, y) => x.slot - y.slot), ...specs.filter((u) => u.side === 'e').sort((x, y) => x.slot - y.slot)];
    this.units = ordered.map((u, i) => ({
      ...u, i, hp: Math.max(1, Math.min(u.maxHp, u.hp0 ?? u.maxHp)), shield: 0, energy: Math.max(0, Math.min(100, u.energy0 ?? 0)),
      // Staggered first swings, so the line does not fire as one.
      cd: Math.round(ATTACK_INTERVAL[u.cls] * TICKS_PER_SECOND * (0.35 + 0.12 * u.slot)),
      stunUntil: 0, rallyUntil: 0, rallyPct: 0, alive: true,
    }));
    this.manual = !!opts.manual;
    this.score = !!opts.score;
    this.rnd = mulberry(seed);
    this.replay = new Map();
    for (const [t, i] of opts.taps ?? []) {
      if (!Number.isInteger(t) || !Number.isInteger(i)) continue;
      const list = this.replay.get(t) ?? [];
      list.push(i); this.replay.set(t, list);
    }
    // Hull auras apply from the start.
    for (const side of ['a', 'e'] as const) {
      const aura = this.side(side).reduce((s, u) => s + (u.passive?.kind === 'hpAura' ? u.passive.pct : 0), 0);
      if (aura) for (const u of this.side(side)) { const f = u.hp / u.maxHp; u.maxHp = Math.round(u.maxHp * (1 + aura / 100)); u.hp = Math.max(1, Math.round(u.maxHp * f)); }
    }
    // A linked Symbiont: the Larva thickens Hullguard hulls, the Mantis sharpens Goliaths.
    this.companion = this.units.find((u) => u.side === 'a' && u.companion)?.companion ?? null;
    const c = this.companion;
    if (c) for (const u of this.side('a')) {
      if (c.kind === 'larva' && u.cls === 'ironclad') { const f = u.hp / u.maxHp; u.maxHp = Math.round(u.maxHp * (1 + 0.15 * c.k)); u.hp = Math.max(1, Math.round(u.maxHp * f)); }
      if (c.kind === 'mantis' && u.cls === 'rally') u.atk = Math.round(u.atk * (1 + 0.12 * c.k));
    }
  }

  companion: { kind: 'eel' | 'nautilus' | 'mantis' | 'larva'; k: number } | null = null;
  /** The Eel's arc (every 10 s: stuns enemy Divers 2 s) and the Larva's spore cloud (every 12 s: 8% hull to all allies). */
  private companionStep(ev: BattleEvent[]) {
    const c = this.companion;
    if (!c) return;
    if (c.kind === 'eel' && this.tick % 100 === 50) {
      for (const f of this.alive('e')) if (f.cls === 'sapper') { const ticks = f.boss ? 10 : 20; f.stunUntil = Math.max(f.stunUntil, this.tick + ticks); ev.push({ k: 'stun', t: f.i, ticks }); }
    }
    if (c.kind === 'larva' && this.tick % 120 === 60) {
      for (const u of this.alive('a')) {
        const amt = Math.min(u.maxHp - u.hp, u.maxHp * 0.08 * c.k * (1 + (u.healPct ?? 0) / 100));
        if (amt > 0) { u.hp += amt; ev.push({ k: 'heal', t: u.i, amt: Math.round(amt) }); }
      }
    }
  }
  /** Attack interval in ticks: the Eel's charge quickens Spearheads by 10%. */
  private interval(u: Unit) {
    const fast = this.companion?.kind === 'eel' && u.side === 'a' && u.cls === 'rifleman' ? 1 + 0.1 * this.companion.k : 1;
    return Math.round((ATTACK_INTERVAL[u.cls] * TICKS_PER_SECOND) / fast);
  }

  side(s: 'a' | 'e') { return this.units.filter((u) => u.side === s); }
  private alive(s: 'a' | 'e') { return this.units.filter((u) => u.side === s && u.alive); }
  allies() { return this.side('a'); }

  /** Is this ally's Ultimate charged and free to fire? */
  ready(i: number) { const u = this.units[i]; return !!u && u.side === 'a' && u.alive && !!u.ult && u.energy >= 100 && u.stunUntil <= this.tick; }

  /** Manual mode: fire this ally's Ultimate on the next tick (it waits if the bar is not full yet). */
  tap(i: number) {
    const u = this.units[i];
    if (!u || u.side !== 'a' || !u.ult || this.done || this.pending.has(i)) return;
    this.pending.add(i);
    this.taps.push([this.tick + 1, i]);
  }

  /** Run to the end and return the result. */
  finish(): { won: boolean; ticks: number; timeout: boolean } {
    while (!this.done) this.step();
    return { won: this.won, ticks: this.tick, timeout: this.timeout };
  }

  step(): BattleEvent[] {
    if (this.done) return [];
    const ev: BattleEvent[] = [];
    this.tick++;
    for (const i of this.replay.get(this.tick) ?? []) { const u = this.units[i]; if (u && u.side === 'a' && u.ult) this.pending.add(i); }
    this.mechanics(ev);
    this.companionStep(ev);
    for (const u of this.units) {
      if (!u.alive) continue;
      if (u.passive?.kind === 'regen' && this.tick % REGEN_EVERY === 0 && u.hp < u.maxHp) {
        const amt = Math.min(u.maxHp - u.hp, u.maxHp * (u.passive.pct / 5) / 100 * (1 + (u.healPct ?? 0) / 100));
        if (amt > 0) { u.hp += amt; ev.push({ k: 'heal', t: u.i, amt: Math.round(amt) }); }
      }
      if (u.stunUntil > this.tick) continue;
      if (this.wantsUlt(u)) { this.fireUlt(u, ev); if (this.checkEnd(ev)) return ev; }
      if (--u.cd <= 0) {
        u.cd += this.interval(u);
        const t = this.target(u);
        if (t) {
          const r = this.hurt(u, t, 1, ev);
          ev.push({ k: 'hit', a: u.i, t: t.i, dmg: r.dmg, crit: r.crit, adv: r.adv, shield: r.shield });
          this.gain(u, ENERGY_PER_ATTACK);
          this.afterHit(u, t, r.dmg + r.shield, ev);
          if (this.checkEnd(ev)) return ev;
        }
      }
    }
    if (this.tick >= MAX_TICKS && !this.done) { this.done = true; this.won = this.score; this.timeout = true; ev.push({ k: 'end', won: this.score, timeout: true }); }
    return ev;
  }

  private wantsUlt(u: Unit): boolean {
    if (u.energy < 100) return false;
    if (u.side === 'e') return !!u.boss;
    if (!u.ult) return false;
    if (!this.manual) return true;
    if (!this.pending.has(u.i)) return false;
    this.pending.delete(u.i);
    return true;
  }

  private gain(u: Unit, n: number) {
    if (!u.alive) return;
    const fast = u.passive?.kind === 'energy' ? 1 + u.passive.pct / 100 : 1;
    u.energy = Math.min(100, u.energy + n * fast);
  }

  private foes(u: Unit) { return this.alive(u.side === 'a' ? 'e' : 'a'); }

  /** Frontline first, facing slot first. Divers flank: they go for the backline. Leviathans swat the frontline. */
  private target(u: Unit): Unit | undefined {
    const foes = this.foes(u);
    if (!foes.length) return undefined;
    const front = foes.filter((f) => f.slot < 2), back = foes.filter((f) => f.slot >= 2);
    const facing = (list: Unit[], want: number) => list.find((f) => f.slot === want) ?? list[0];
    if (u.cls === 'sapper' && !u.boss && back.length) return facing(back, 2 + (u.slot % 3));
    if (front.length) return facing(front, u.slot % 2);
    return facing(back, 2 + (u.slot % 3));
  }

  private aura(side: 'a' | 'e', kind: PassiveKind) {
    return this.alive(side).reduce((s, x) => s + (x.passive?.kind === kind ? x.passive.pct : 0), 0);
  }

  /** Deal `mult` × attack to t. Returns the hull damage, the shield soaked, crit and counter. */
  private hurt(a: Unit, t: Unit, mult: number, _ev: BattleEvent[], opts: { noCrit?: boolean; pierce?: boolean } = {}) {
    let atk = a.atk * mult * (1 + this.aura(a.side, 'atkAura') / 100) * (1 + (a.dmgPct ?? 0) / 100);
    const by = t.takenBy?.[a.cls];
    if (by) atk *= 1 + by / 100;
    if (a.rallyUntil > this.tick) atk *= 1 + a.rallyPct / 100;
    let adv: -1 | 0 | 1 = 0;
    if (BEATS[a.cls] === t.cls) { atk *= 1 + COUNTER_PCT / 100; adv = 1; }
    else if (BEATS[t.cls] === a.cls) { atk *= 1 - COUNTER_PCT / 100; adv = -1; }
    if (a.cls === 'rally' && t.boss) atk *= 1 + GOLIATH_BOSS_PCT / 100;
    if (a.passive?.kind === 'execute' && t.hp < t.maxHp * 0.3) atk *= 1 + a.passive.pct / 100;
    let def = t.def;
    if (t.passive?.kind === 'lowArmor' && t.hp < t.maxHp * 0.5) def *= 1 + t.passive.pct / 100;
    if (opts.pierce) def *= 0.5;
    let crit = false;
    if (!opts.noCrit) {
      const chance = CRIT_CHANCE + (a.critPct ?? 0) / 100 + (a.passive?.kind === 'bossCrit' && t.boss ? a.passive.pct / 100 : 0);
      crit = this.rnd() < chance;
    }
    const spread = 0.92 + this.rnd() * 0.16;
    let dmg = atk * (100 / (100 + def)) * spread * (crit ? CRIT_MULT + (a.critDmgPct ?? 0) / 100 : 1);
    dmg = Math.max(1, Math.round(dmg));
    let shield = 0;
    if (t.shield > 0) { shield = Math.min(t.shield, dmg); t.shield -= shield; dmg -= shield; }
    t.hp -= dmg;
    if (a.side === 'a') this.dealt += dmg + shield;
    if (this.score && t.side === 'e') t.hp = t.maxHp; // the Trial's Leviathan cannot be killed
    return { dmg, shield, crit, adv };
  }

  /** Energy for being hit, thorns, and the kill. */
  private afterHit(a: Unit, t: Unit, taken: number, ev: BattleEvent[]) {
    this.gain(t, (taken / t.maxHp) * ENERGY_PER_HIT);
    const reflect = (t.passive?.kind === 'thorns' ? t.passive.pct : 0) + (t.thornsPct ?? 0);
    if (reflect > 0 && t.alive && a.alive && t.hp > 0 && a.cls !== 'rifleman') {
      const back = Math.max(1, Math.round(taken * reflect / 100));
      a.hp -= back;
      ev.push({ k: 'dmg', a: t.i, t: a.i, dmg: back, crit: false, adv: 0, shield: 0, src: 'thorns' });
      if (a.hp <= 0) this.kill(a, ev);
    }
    if (t.hp <= 0) this.kill(t, ev);
  }

  private kill(u: Unit, ev: BattleEvent[]) {
    if (!u.alive) return;
    u.alive = false; u.hp = 0; u.shield = 0; u.energy = 0;
    this.pending.delete(u.i);
    ev.push({ k: 'die', u: u.i });
  }

  private checkEnd(ev: BattleEvent[]): boolean {
    if (this.done) return true;
    const e = this.alive('e').length, a = this.alive('a').length;
    if (e && a) return false;
    if (this.score && a) return false;
    this.done = true; this.won = e === 0;
    ev.push({ k: 'end', won: this.won, timeout: false });
    return true;
  }

  private strike(a: Unit, t: Unit, mult: number, src: UltKind | 'slam', ev: BattleEvent[], opts: { pierce?: boolean } = {}) {
    if (!t.alive) return;
    const r = this.hurt(a, t, mult, ev, { noCrit: src !== 'barrage' && src !== 'pierce', pierce: opts.pierce });
    ev.push({ k: 'dmg', a: a.i, t: t.i, dmg: r.dmg, crit: r.crit, adv: r.adv, shield: r.shield, src });
    this.afterHit(a, t, r.dmg + r.shield, ev);
  }

  /** Trial bosses: the Kraken's tentacles every 8 s, the Angler's blinding pulse every 10 s. */
  private mechanics(ev: BattleEvent[]) {
    for (const b of this.units) {
      if (!b.alive || !b.mech || b.stunUntil > this.tick) continue;
      if (b.mech === 'kraken' && this.tick % 80 === 0) {
        const front = this.alive('a').filter((f) => f.slot < 2);
        const countered = this.tick - this.lastAoe <= 80;
        ev.push({ k: 'mech', a: b.i, kind: 'tentacles', t: front.map((f) => f.i), countered });
        if (!countered) for (const f of front) { f.stunUntil = Math.max(f.stunUntil, this.tick + 30); ev.push({ k: 'stun', t: f.i, ticks: 30 }); }
      }
      if (b.mech === 'angler' && this.tick % 100 === 0) {
        const back = this.alive('a').filter((f) => f.slot >= 2);
        const countered = this.alive('a').some((f) => f.shield > 0);
        ev.push({ k: 'mech', a: b.i, kind: 'blind', t: back.map((f) => f.i), countered });
        if (!countered) for (const f of back) f.energy = Math.max(0, f.energy - 50);
      }
    }
  }

  private fireUlt(u: Unit, ev: BattleEvent[]) {
    u.energy = 0;
    const foes = this.foes(u), friends = this.alive(u.side);
    if (u.side === 'e') {
      // Leviathans slam the whole squad; a guard's slam only reaches the frontline.
      const hit = u.boss === 'boss' ? foes : foes.filter((f) => f.slot < 2).concat(foes.filter((f) => f.slot < 2).length ? [] : foes.slice(0, 2));
      ev.push({ k: 'ult', a: u.i, kind: 'slam', t: hit.map((f) => f.i) });
      for (const f of hit) this.strike(u, f, u.boss === 'boss' ? 0.9 : 1.2, 'slam', ev);
      return;
    }
    const ult = u.ult!;
    const p = ult.pct / 100;
    switch (ult.kind) {
      case 'shockwave':
        this.lastAoe = this.tick;
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: foes.map((f) => f.i) });
        for (const f of foes) this.strike(u, f, p, 'shockwave', ev);
        break;
      case 'shield':
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: friends.map((f) => f.i) });
        for (const f of friends) {
          const amt = Math.min(f.maxHp * 0.6 - f.shield, u.maxHp * p);
          if (amt > 0) { f.shield += amt; ev.push({ k: 'shield', t: f.i, amt: Math.round(amt) }); }
        }
        break;
      case 'barrage': {
        const hit: number[] = [];
        for (let n = 0; n < 5; n++) {
          const live = this.foes(u);
          if (!live.length) break;
          const t = live.reduce((m, f) => (f.hp < m.hp ? f : m), live[0]);
          hit.push(t.i);
        }
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: hit });
        for (let n = 0; n < 5; n++) {
          const live = this.foes(u);
          if (!live.length) break;
          this.strike(u, live.reduce((m, f) => (f.hp < m.hp ? f : m), live[0]), p, 'barrage', ev);
        }
        break;
      }
      case 'stun': {
        const t = this.target(u);
        const near = foes.slice().sort((x, y) => x.slot - y.slot).slice(0, 2);
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: [...new Set([...(t ? [t.i] : []), ...near.map((f) => f.i)])] });
        if (t) this.strike(u, t, p, 'stun', ev);
        for (const f of near) if (f.alive) { const ticks = f.boss ? Math.round(STUN_TICKS / 2) : STUN_TICKS; f.stunUntil = Math.max(f.stunUntil, this.tick + ticks); ev.push({ k: 'stun', t: f.i, ticks }); }
        break;
      }
      case 'repair':
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: friends.map((f) => f.i) });
        for (const f of friends) {
          const amt = Math.min(f.maxHp - f.hp, u.atk * p * (1 + (f.healPct ?? 0) / 100));
          if (amt > 0) { f.hp += amt; ev.push({ k: 'heal', t: f.i, amt: Math.round(amt) }); }
        }
        break;
      case 'pierce': {
        const t = foes.reduce((m, f) => (f.hp > m.hp ? f : m), foes[0]);
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: t ? [t.i] : [] });
        if (t) this.strike(u, t, t.mech === 'dreadnought' ? p * 1.5 : p, 'pierce', ev, { pierce: true });
        break;
      }
      case 'rally':
        ev.push({ k: 'ult', a: u.i, kind: ult.kind, t: friends.map((f) => f.i) });
        for (const f of friends) { f.rallyUntil = this.tick + RALLY_TICKS; f.rallyPct = Math.max(f.rallyUntil > this.tick ? f.rallyPct : 0, ult.pct); ev.push({ k: 'rally', t: f.i, pct: ult.pct }); }
        break;
    }
  }
}

/** One number for how strong a line-up is: hull × armor against damage per second. */
export function unitPower(u: Pick<UnitSpec, 'maxHp' | 'atk' | 'def' | 'cls'>): number {
  const ehp = u.maxHp * (1 + u.def / 100);
  const dps = u.atk / ATTACK_INTERVAL[u.cls];
  return Math.sqrt(ehp * dps) * 1.6;
}
export const sidePower = (units: Pick<UnitSpec, 'maxHp' | 'atk' | 'def' | 'cls'>[]) => Math.round(units.reduce((s, u) => s + unitPower(u), 0));

/** The fight's seed: the stage and the attempt number, so a retry plays out a little differently. */
export const battleSeed = (g: number, attempt: number) => (Math.imul(g, 0x9e3779b1) ^ Math.imul(attempt + 1, 0x85ebca77)) | 0;
