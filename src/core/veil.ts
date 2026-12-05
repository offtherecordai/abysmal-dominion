/**
 * Ghost Veil: the spectral dome that takes a commander's Home Dome out of PvP.
 *
 * Six consumable tiers (2h, 8h, 24h, 3d, 7d, 30d) sit in the inventory (`state.veils`) until they are raised.
 * While a veil stands:
 *  - nobody can scout, raid or rally against the dome, and a hostile fleet already on its way bounces
 *    harmlessly on arrival with a "Target Dome Protected by Ghost Veil" log entry;
 *  - its holder can still hunt trench monsters, answer Distress Beacons (Stranded Pods), gather, and sail in
 *    Covenant Hunts, but scouting or attacking another commander, or marching on The Sunken Citadel, first
 *    shatters the veil and starts a 15-minute cooldown before another can be raised.
 * New commanders start under a 3-day Newcomer Ghost Veil; losing a defense raises a 30-minute emergency one.
 *
 * The rules live here so the browser and the game server agree on them. This module only knows the state:
 * the map overlay is ui/veilfx.ts.
 */
import { CITADEL_NAME, type Tile } from './world';
import { hash01, tilePos, toCoord } from './mapgeo';
import { DAY, HOUR, MIN, log, type GameState } from './state';

export type VeilTier = '2h' | '8h' | '24h' | '3d' | '7d' | '30d';
/** What raised the veil that is up: an inventory item, the newcomer grace period, or a lost defense. */
export type VeilKind = VeilTier | 'newcomer' | 'emergency' | 'recovery';

export interface VeilDef {
  tier: VeilTier; name: string;
  /** Duration badge on item cards and shop packs. */
  badge: string;
  ms: number;
  /** Store SKU that sells it, and the pack name when it is sold as a bundle. */
  sku: string; pack?: string;
  /** Crystal-equivalent worth, for honest value labels. */
  value: number;
}
export const VEIL_TIERS: readonly VeilTier[] = ['2h', '8h', '24h', '3d', '7d', '30d'];
export const VEILS: Record<VeilTier, VeilDef> = {
  '2h': { tier: '2h', name: '2-Hour Ghost Veil', badge: '2H', ms: 2 * HOUR, sku: 'veil_2h', value: 120 },
  '8h': { tier: '8h', name: '8-Hour Ghost Veil', badge: '8H', ms: 8 * HOUR, sku: 'veil_8h', value: 400 },
  '24h': { tier: '24h', name: '24-Hour Ghost Veil', badge: '24H', ms: 24 * HOUR, sku: 'veil_24h', value: 1000 },
  '3d': { tier: '3d', name: '3-Day Ghost Veil', badge: '3D', ms: 3 * DAY, sku: 'veil_3d', value: 2500 },
  '7d': { tier: '7d', name: '7-Day Ghost Veil', badge: '7D', ms: 7 * DAY, sku: 'veil_7d', pack: 'Weekly Fortress Pack', value: 5000 },
  '30d': { tier: '30d', name: '30-Day Ghost Veil', badge: '30D', ms: 30 * DAY, sku: 'veil_30d', pack: 'Monthly Sovereign Pack', value: 15000 },
};
export const isVeilTier = (v: unknown): v is VeilTier => typeof v === 'string' && (VEIL_TIERS as readonly string[]).includes(v);

export const EMERGENCY_VEIL_MIN = 30;
/** After a forced teleport: a grace period on the new coordinate. */
export const RECOVERY_VEIL_MIN = 120;
export const VEIL_COOLDOWN_MIN = 15;
/** The battle / recon log entry when a march or probe meets a veiled dome. */
export const VEIL_BOUNCE = 'Target Dome Protected by Ghost Veil';
/** The warning a veiled commander must accept before a hostile act. */
export const VEIL_WARNING = `Launching a recon probe or attack against another Commander will shatter your active Ghost Veil and trigger a ${VEIL_COOLDOWN_MIN}-minute cooldown. Shatter Ghost Veil and proceed?`;
/** Refusal reasons the client answers with a prompt rather than a toast. */
export const VEIL_CONFIRM = 'Shatter your Ghost Veil to proceed';
export const VEIL_OVERWRITE = 'A Ghost Veil is already active';

export type VeilResult = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): VeilResult => ({ ok: false, reason });

// ---------------- Your veil ----------------
export const veiled = (s: GameState) => s.pvp.veilUntil > s.now;
export const veilLeft = (s: GameState) => Math.max(0, s.pvp.veilUntil - s.now);
export const veilCooldown = (s: GameState) => Math.max(0, s.pvp.veilCooldownUntil - s.now);
export const veilCount = (s: GameState, tier: VeilTier) => Math.max(0, Math.floor(s.veils?.[tier] ?? 0));
export const veilsOwned = (s: GameState) => VEIL_TIERS.reduce((a, t) => a + veilCount(s, t), 0);

export function veilName(kind: VeilKind | null | undefined): string {
  if (kind === 'newcomer') return 'Newcomer Ghost Veil';
  if (kind === 'emergency') return 'Emergency Ghost Veil';
  if (kind === 'recovery') return 'Recovery Ghost Veil';
  return kind && VEILS[kind] ? VEILS[kind].name : 'Ghost Veil';
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Countdown as the HUD shows it: `HH:MM:SS` inside a day, `DDd HHh` beyond it. */
export function veilClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600);
  if (d > 0) return `${pad(d)}d ${pad(h)}h`;
  return `${pad(h)}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;
}

/** A veil's length in words, for prompts and the log: "8 hours", "3 days". */
export const veilSpan = (ms: number) => (ms > DAY ? `${Math.round(ms / DAY)} days` : `${Math.round(ms / HOUR)} hours`);

/** Put Ghost Veils into the inventory (store packs, quest chests, live-ops mail). */
export function grantVeil(s: GameState, tier: VeilTier, amount = 1) {
  if (!VEILS[tier]) return;
  const bag = (s.veils ??= { '2h': 0, '8h': 0, '24h': 0, '3d': 0, '7d': 0, '30d': 0 });
  bag[tier] = veilCount(s, tier) + Math.max(0, Math.floor(amount));
}
/** Protection that older saves, offers and mail still describe in hours: the longest tier that fits. */
export function tierForHours(hours: number): VeilTier {
  let best: VeilTier = '2h';
  for (const t of VEIL_TIERS) if (VEILS[t].ms <= hours * HOUR + 1) best = t;
  return best;
}

function raise(s: GameState, kind: VeilKind, until: number) {
  s.pvp.veilUntil = until; s.pvp.veilKind = kind;
  if (s.pvp.incoming && s.pvp.incoming.arriveAt > s.now) log(s, `Ghost Veil raised: ${s.pvp.incoming.attacker}'s fleet will bounce off it.`);
}

/**
 * Raise a Ghost Veil from the inventory. The new veil replaces whatever is up (it does not add to it), so
 * raising one over an active veil needs `overwrite`: the client asks first.
 */
export function useVeil(s: GameState, tier: VeilTier, overwrite = false): VeilResult {
  const def = VEILS[tier];
  if (!def) return fail('Unknown Ghost Veil');
  if (veilCount(s, tier) < 1) return fail(`No ${def.name} in your inventory`);
  if (veilCooldown(s) > 0) return fail(`Ghost Veil recharging: ready in ${veilClock(veilCooldown(s))}`);
  if (veiled(s) && !overwrite) return fail(VEIL_OVERWRITE);
  const replaced = veiled(s);
  s.veils[tier] = veilCount(s, tier) - 1;
  raise(s, tier, s.now + def.ms);
  log(s, `${def.name} raised${replaced ? ' (timer overwritten)' : ''}: your dome is hidden from raids and recon for ${veilSpan(def.ms)}.`);
  return { ok: true };
}

/** A lost defense: 30 minutes of cover, unless a longer veil is somehow already up. */
export function emergencyVeil(s: GameState) {
  const until = s.now + EMERGENCY_VEIL_MIN * MIN;
  if (s.pvp.veilUntil < until) { s.pvp.veilUntil = until; s.pvp.veilKind = 'emergency'; }
}

/** A forced teleport: two hours of cover on the new coordinate, unless a longer veil is already up. */
export function recoveryVeil(s: GameState) {
  const until = s.now + RECOVERY_VEIL_MIN * MIN;
  if (s.pvp.veilUntil < until) { s.pvp.veilUntil = until; s.pvp.veilKind = 'recovery'; }
}

/** A hostile act by the veil's holder: the veil is gone and none can be raised for 15 minutes. */
export function shatterVeil(s: GameState): boolean {
  if (!veiled(s)) return false;
  s.pvp.veilUntil = s.now; s.pvp.veilKind = null;
  s.pvp.veilCooldownUntil = s.now + VEIL_COOLDOWN_MIN * MIN;
  log(s, `Ghost Veil shattered: your dome is exposed, and a new veil cannot be raised for ${VEIL_COOLDOWN_MIN} minutes.`);
  return true;
}

/**
 * Gate for hostile acts (scouting or attacking another commander, marching on The Sunken Citadel). Call it
 * last, once everything else about the action is valid, then `shatterVeil` right before the action commits.
 */
export function veilGate(s: GameState, shatter: boolean): VeilResult {
  return veiled(s) && !shatter ? fail(VEIL_CONFIRM) : { ok: true };
}

/** Each tick: note the moment a veil runs out, once. Returns true when it just faded. */
export function tickVeil(s: GameState): boolean {
  if (!s.pvp.veilKind || veiled(s)) return false;
  const name = veilName(s.pvp.veilKind);
  s.pvp.veilKind = null;
  log(s, `Your ${name} has faded: the dome is exposed to raids and recon.`);
  return true;
}

// ---------------- Other domes ----------------
/** Rival strongholds raise veils of their own: about a third of the 6-hour windows, seeded so every client and the server agree. */
export const RIVAL_VEIL_WINDOW = 6 * HOUR;
export function rivalVeilUntil(s: GameState, tileId: string): number {
  const w = Math.floor(s.now / RIVAL_VEIL_WINDOW);
  return hash01(`${tileId}:veil:${w}`, 57) < 0.34 ? (w + 1) * RIVAL_VEIL_WINDOW : 0;
}

export interface TileVeil { until: number; kind: VeilKind | null; yours: boolean }
/** The Ghost Veil over a dome on the map, if one is up. */
export function tileVeil(s: GameState, t: Tile): TileVeil | null {
  if (t.kind === 'home') return veiled(s) ? { until: s.pvp.veilUntil, kind: s.pvp.veilKind, yours: true } : null;
  if (t.kind === 'rival') { const until = rivalVeilUntil(s, t.id); return until > s.now ? { until, kind: null, yours: false } : null; }
  return null;
}
/** Is the dome standing on grid coordinate (X, Y) under a Ghost Veil? Returns the tile and its veil, or null. */
export function veilAt(s: GameState, X: number, Y: number): (TileVeil & { tile: Tile }) | null {
  for (const t of s.world.tiles) {
    if (t.kind !== 'home' && t.kind !== 'rival') continue;
    const p = tilePos(t), c = toCoord(p.x, p.y);
    if (c.X !== X || c.Y !== Y) continue;
    const v = tileVeil(s, t);
    return v ? { ...v, tile: t } : null;
  }
  return null;
}
/** Tiles that count as attacking another commander: rival domes and The Sunken Citadel. Vents, ruins and monsters are PvE. */
export const hostileTile = (t: Tile) => t.kind === 'rival' || t.kind === 'citadel';
export const HOSTILE_TARGETS = `another commander's dome or ${CITADEL_NAME}`;
