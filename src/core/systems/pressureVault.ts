/**
 * The Dome Observation Vault: a dark-glass side cavern off the Dome where commanders mount trophies, bioluminescent
 * coral and monuments on illuminated pads. Expansion sectors are bored open with Bore Drills or Abyssal Alloy. Every
 * mounted piece raises the Dome Habitation Rating and adds a small permanent bonus. Milestone trophies come from real
 * achievements. Other commanders can inspect a Vault and send one Sonar Pulse / Commendation a day for a small
 * resource reward on both sides (online through server/src/vault.ts).
 */
import type { ResourceBag } from '../../data/resources';
import type { GameState } from '../state';
import { dayIndex } from '../state';
import { exp } from '../expstate';
import { systems, VAULT_PADS, type VaultState } from './state';

export type VaultBuff = 'production' | 'repair' | 'hullguardHp' | 'attack' | 'defense' | 'march' | 'gather';
export const BUFF_TEXT: Record<VaultBuff, string> = {
  production: 'Magma Core Output', repair: 'Submarine Drydock Repair Speed', hullguardHp: 'Hullguard Hull HP', attack: 'All Crew Attack',
  defense: 'All Crew Defense', march: 'Submarine Cruise Speed', gather: 'Dredging Yield',
};
export type VaultKind = 'trophy' | 'coral' | 'monument';
export interface VaultItem {
  id: string; name: string; kind: VaultKind; rating: number; buff: VaultBuff; pct: number; color: string; text: string;
  /** Trophies: the achievement (checked live). Coral and monuments: the price. */
  need?: (s: GameState) => boolean; needText?: string;
  cost?: { res?: ResourceBag; crystals?: number; drills?: number };
}
const coreLevel = (s: GameState) => Object.values(s.plots).reduce((a, p) => (p.building === 'magmacore' ? Math.max(a, p.level) : a), 0);
const bestSurge = (s: GameState) => Math.max(s.systems?.surge?.merits ?? 0, ...(s.systems?.surge?.history ?? []).map((h) => h.merits));
export const VAULT_ITEMS: VaultItem[] = [
  { id: 'kraken_cranium', name: 'Trench Kraken Cranium', kind: 'trophy', rating: 120, buff: 'hullguardHp', pct: 2, color: '#a78bfa', text: 'The skull of a felled Trench Kraken.',
    need: (s) => (s.stats.rallies ?? 0) >= 25, needText: 'Defeat 25 Trench Krakens' },
  { id: 'citadel_model', name: 'Sunken Citadel Scale Model', kind: 'trophy', rating: 150, buff: 'production', pct: 2, color: '#38d6ff', text: 'Cast after a Sunken Citadel Conquest.',
    need: (s) => !!s.citadel?.last || (s.citadel?.history?.length ?? 0) > 0, needText: 'Take part in a Sunken Citadel Conquest' },
  { id: 'reef_arch', name: 'Bioluminescent Reef Arch', kind: 'trophy', rating: 100, buff: 'repair', pct: 1.5, color: '#2dd4bf', text: 'A living arch grown over many dives.',
    need: (s) => (s.sublevel ? exp(s).stage : 0) >= 50, needText: 'Reach Depth Milestone 50 (or buy it)', cost: { crystals: 600 } },
  { id: 'vent_spire', name: 'Magma Vent Spire', kind: 'trophy', rating: 130, buff: 'production', pct: 2, color: '#5b8cff', text: 'A cooled spire from the Magma Core’s first vent.',
    need: (s) => coreLevel(s) >= 15, needText: 'Raise the Magma Core to level 15' },
  { id: 'leviathan_jaw', name: 'Leviathan Jawbone', kind: 'trophy', rating: 80, buff: 'attack', pct: 1, color: '#c4b5fd', text: 'Proof of fifty Sea Monster hunts.',
    need: (s) => (s.stats.monstersKilled ?? 0) >= 50, needText: 'Hunt 50 Sea Monsters' },
  { id: 'surge_beacon', name: 'Surge Breakwater Beacon', kind: 'trophy', rating: 90, buff: 'defense', pct: 1, color: '#7ff3ff', text: 'Lit for an Abyssal Pressure Storm held with honour.',
    need: (s) => bestSurge(s) >= 6000, needText: 'Earn 6,000 points in one storm defense' },
  { id: 'glowkelp', name: 'Glowkelp Garden', kind: 'coral', rating: 30, buff: 'production', pct: 1, color: '#34d399', text: 'Swaying kelp lit from within.', cost: { res: { rations: 2500 } } },
  { id: 'lantern_coral', name: 'Lantern Coral Spire', kind: 'coral', rating: 40, buff: 'repair', pct: 1, color: '#22d3ee', text: 'Branching coral that glows like lanterns.', cost: { res: { obsidian: 3500 } } },
  { id: 'violet_anemone', name: 'Violet Anemone Bloom', kind: 'coral', rating: 60, buff: 'hullguardHp', pct: 1, color: '#a78bfa', text: 'A slow pulse of violet light.', cost: { crystals: 150 } },
  { id: 'pearl_lattice', name: 'Pearl-Lattice Tree', kind: 'coral', rating: 70, buff: 'march', pct: 1.5, color: '#93c5fd', text: 'Nacre branches strung with light.', cost: { res: { orichalcum: 4000 }, drills: 2 } },
  { id: 'pressure_column', name: 'Founders’ Pressure Column', kind: 'monument', rating: 90, buff: 'defense', pct: 1, color: '#7c93ad', text: 'Every founder’s name, cut in titanium.', cost: { res: { orichalcum: 8000 } } },
  { id: 'sonar_monolith', name: 'Sonar Monolith', kind: 'monument', rating: 90, buff: 'gather', pct: 1.5, color: '#38bdf8', text: 'It hums at the trench’s own frequency.', cost: { drills: 12 } },
];
export const ITEM_BY_ID = Object.fromEntries(VAULT_ITEMS.map((i) => [i.id, i])) as Record<string, VaultItem>;
/** Clearing sector 2, 3, 4: Bore Drills, or Abyssal Alloy instead. */
export const SECTOR_DRILLS = [0, 0, 10, 25, 50];
export const SECTOR_ALLOY = [0, 0, 3000, 9000, 20000];
export const RATING_TIERS = [
  { min: 0, name: 'Bare Cavern' }, { min: 150, name: 'Lit Grotto' }, { min: 400, name: 'Living Reef' }, { min: 800, name: 'Abyssal Gallery' }, { min: 1200, name: 'Sovereign Vault' },
];
export const PULSES_PER_DAY = 5;
export const PULSE_GIFT: ResourceBag = { rations: 600, obsidian: 400 };

export const vault = (s: GameState): VaultState => systems(s).vault;
const res = (s: GameState, b: ResourceBag) => Object.entries(b).every(([k, n]) => (s.resources[k as keyof typeof s.resources] ?? 0) >= (n ?? 0));
const pay = (s: GameState, b: ResourceBag) => { for (const [k, n] of Object.entries(b)) s.resources[k as keyof typeof s.resources] -= n ?? 0; };
/** Can this piece go on a pad: a trophy whose achievement is met, or a piece bought. */
export const available = (s: GameState, id: string) => { const it = ITEM_BY_ID[id]; return !!it && (vault(s).owned.includes(id) || (it.kind === 'trophy' && !!it.need?.(s))); };
export const placed = (v: VaultState) => v.pads.filter((x): x is string => !!x && !!ITEM_BY_ID[x]);

/** Habitation Rating of any Vault (yours or one you inspect). */
export function rating(v: VaultState): number { return placed(v).reduce((a, id) => a + ITEM_BY_ID[id].rating, 0) + (v.sectors - 1) * 25; }
export const ratingTier = (r: number) => RATING_TIERS.reduce((t, x, i) => (r >= x.min ? i : t), 0);
/** The Vault's permanent bonuses (percent by kind), plus +0.5% Magma Core Output per rating tier. */
export function buffs(s: GameState): Record<VaultBuff, number> {
  const out: Record<VaultBuff, number> = { production: 0, repair: 0, hullguardHp: 0, attack: 0, defense: 0, march: 0, gather: 0 };
  if (!s.systems) return out;
  const v = vault(s);
  for (const id of placed(v)) out[ITEM_BY_ID[id].buff] += ITEM_BY_ID[id].pct;
  out.production += ratingTier(rating(v)) * 0.5;
  return out;
}

type R = { ok: true; name?: string } | { ok: false; reason: string };
export function expand(s: GameState, by: 'drills' | 'alloy'): R {
  const v = vault(s);
  if (v.sectors >= 4) return { ok: false, reason: 'Every sector is open' };
  const next = v.sectors + 1;
  if (by === 'drills') {
    if ((s.materials.boreDrills ?? 0) < SECTOR_DRILLS[next]) return { ok: false, reason: `Needs ${SECTOR_DRILLS[next]} Bore Drills` };
    s.materials.boreDrills = (s.materials.boreDrills ?? 0) - SECTOR_DRILLS[next];
  } else {
    if (s.resources.orichalcum < SECTOR_ALLOY[next]) return { ok: false, reason: `Needs ${SECTOR_ALLOY[next]} Abyssal Alloy` };
    s.resources.orichalcum -= SECTOR_ALLOY[next];
  }
  v.sectors = next;
  return { ok: true, name: String(next) };
}
export function buy(s: GameState, id: string): R {
  const it = ITEM_BY_ID[id], v = vault(s);
  if (!it || !it.cost) return { ok: false, reason: 'Not for sale' };
  if (v.owned.includes(id)) return { ok: false, reason: 'Already yours' };
  const c = it.cost;
  if (c.res && !res(s, c.res)) return { ok: false, reason: 'Not enough resources' };
  if (c.crystals && s.crystals < c.crystals) return { ok: false, reason: `Needs ${c.crystals} Crystals` };
  if (c.drills && (s.materials.boreDrills ?? 0) < c.drills) return { ok: false, reason: `Needs ${c.drills} Bore Drills` };
  if (c.res) pay(s, c.res);
  if (c.crystals) s.crystals -= c.crystals;
  if (c.drills) s.materials.boreDrills = (s.materials.boreDrills ?? 0) - c.drills;
  v.owned.push(id);
  return { ok: true, name: it.name };
}
/** Mount a piece on a pad ('' clears the pad). A piece already mounted elsewhere moves. */
export function place(s: GameState, pad: number, id: string): R {
  const v = vault(s);
  if (!Number.isInteger(pad) || pad < 0 || pad >= VAULT_PADS) return { ok: false, reason: 'Unknown pad' };
  if (pad >= v.sectors * 4) return { ok: false, reason: 'Bore that sector open first' };
  if (id && !available(s, id)) return { ok: false, reason: ITEM_BY_ID[id]?.needText ?? 'Not unlocked yet' };
  if (id) v.pads = v.pads.map((x) => (x === id ? null : x));
  v.pads[pad] = id || null;
  return { ok: true };
}

// ---------------- Sonar Pulse / Commendation ----------------
function rollDay(s: GameState) { const v = vault(s), d = dayIndex(s.now); if (v.day !== d) { v.day = d; v.sent = []; } }
export const pulsesLeft = (s: GameState) => { rollDay(s); return PULSES_PER_DAY - vault(s).sent.length; };
/** Send a Commendation (both sides get the gift: the receiver's half is applied by `receivePulse`). */
export function sendPulse(s: GameState, target: string): R {
  rollDay(s);
  const v = vault(s);
  if (v.sent.includes(target)) return { ok: false, reason: 'You already pinged that Vault today' };
  if (v.sent.length >= PULSES_PER_DAY) return { ok: false, reason: `${PULSES_PER_DAY} Sonar Pulses a day` };
  v.sent.push(target);
  for (const [k, n] of Object.entries(PULSE_GIFT)) s.resources[k as keyof typeof s.resources] += n ?? 0;
  return { ok: true };
}
export function receivePulse(s: GameState, from: string) {
  const v = vault(s);
  v.got++;
  v.log = [{ at: s.now, from: from.slice(0, 24) }, ...v.log].slice(0, 20);
  for (const [k, n] of Object.entries(PULSE_GIFT)) s.resources[k as keyof typeof s.resources] += n ?? 0;
}

/** A simulated neighbour's Vault (offline inspection): seeded, so it looks the same every visit. */
export function neighbourVault(key: string, power: number): VaultState {
  let h = 2166136261; for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h >>> 0) % 10000) / 10000; };
  const sectors = 1 + Math.min(3, Math.floor(rnd() * 2 + power / 40000));
  const all = [...VAULT_ITEMS];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const pool = all.slice(0, Math.min(sectors * 4, 3 + Math.floor(rnd() * sectors * 3)));
  const pads = Array.from({ length: VAULT_PADS }, (_, i) => (i < sectors * 4 && pool.length && rnd() < 0.8 ? pool.pop()!.id : null));
  return { sectors, pads, owned: [], day: -1, sent: [], got: Math.floor(rnd() * 40), log: [] };
}
