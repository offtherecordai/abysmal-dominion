/**
 * Live-ops remote config. At startup the client fetches `/liveops.json` (no-cache) and applies a validated
 * subset: offer value targets, pop-up caps, event point multipliers, a message-of-the-day and compensation mail.
 * Ops can change these without shipping a client build; a backend can serve the same JSON per player segment.
 */
import { SERVER_EVENTS } from '../data/content';
import { applyGrants } from '../core/grants';
import { eventMultipliers } from '../core/progress';
import { log, type GameState } from '../core/state';
import { isVeilTier } from '../core/veil';
import type { Grant } from '../monetization/catalog';
import { setValueTargets } from '../monetization/offers';
import { setEraStarts } from '../core/eras';

export interface MailItem { id: string; title: string; body: string; grants: Grant[]; until: string }
export interface LiveOpsConfig {
  version: number;
  motd?: { text: string; until: string } | null;
  offers?: { valueTargets?: number[]; popupDailyCap?: number; popupCooldownMin?: number };
  events?: Record<string, { pointsMult?: number }>;
  mail?: MailItem[];
  /** Trench Eras (core/eras.ts): the six era start days, to move the long-term schedule without a code change. */
  eras?: { startDays?: number[] };
}

let current: LiveOpsConfig = { version: 0 };
export const liveOps = () => current;

const GRANT_TYPES = new Set(['crystals', 'resources', 'acceleratorMinutes', 'silverKeys', 'goldKeys', 'stamina', 'skillManuals', 'relicEssence', 'veil', 'shield', 'batteryPacks', 'batteryCells']);
const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

/** Reject anything malformed; mail can only grant low-risk currencies, never heroes, Prestige, skins or passes. */
export function validate(raw: unknown): LiveOpsConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: LiveOpsConfig = { version: num(r.version, 0, 1e9) ?? 0 };
  const motd = r.motd as Record<string, unknown> | undefined;
  if (motd && typeof motd.text === 'string' && typeof motd.until === 'string') out.motd = { text: motd.text.slice(0, 280), until: motd.until };
  const o = r.offers as Record<string, unknown> | undefined;
  if (o) out.offers = {
    valueTargets: Array.isArray(o.valueTargets) ? o.valueTargets.map((x) => num(x, 1, 12) ?? 1).slice(0, 5) : undefined,
    popupDailyCap: num(o.popupDailyCap, 0, 6), popupCooldownMin: num(o.popupCooldownMin, 10, 1440),
  };
  const ev = r.events as Record<string, Record<string, unknown>> | undefined;
  if (ev) out.events = Object.fromEntries(SERVER_EVENTS.filter((e) => ev[e.id]).map((e) => [e.id, { pointsMult: num(ev[e.id].pointsMult, 0, 5) }]));
  if (Array.isArray(r.mail)) out.mail = (r.mail as Record<string, unknown>[]).filter((m) => typeof m.id === 'string' && typeof m.title === 'string' && typeof m.until === 'string' && Array.isArray(m.grants))
    .map((m) => ({ id: m.id as string, title: (m.title as string).slice(0, 80), body: String(m.body ?? '').slice(0, 400), until: m.until as string,
      grants: (m.grants as Grant[]).filter((g) => g && GRANT_TYPES.has(g.type) && (g.type !== 'veil' || (isVeilTier(g.tier) && Number.isInteger(g.amount) && g.amount > 0 && g.amount <= 10))).slice(0, 6) }));
  return out;
}

/** Apply to the running game. Pop-up caps may only tighten the compliance defaults, never loosen them. */
export function applyLiveOps(s: GameState, cfg: LiveOpsConfig) {
  if (current !== cfg) setLiveOpsGlobals(cfg);
  if (cfg.offers?.popupDailyCap != null) s.compliance.popupDailyCap = Math.min(s.compliance.popupDailyCap, cfg.offers.popupDailyCap);
  if (cfg.offers?.popupCooldownMin != null) s.compliance.popupGlobalCooldownMin = Math.max(s.compliance.popupGlobalCooldownMin, cfg.offers.popupCooldownMin);
}

/**
 * Process-wide settings (offer value targets, event multipliers, MOTD/mail). The game server calls this once while
 * its module loads, because Nakama freezes module globals afterwards; per-player calls then skip it.
 */
export function setLiveOpsGlobals(cfg: LiveOpsConfig) {
  current = cfg;
  setValueTargets(cfg.offers?.valueTargets ?? null);
  setEraStarts(cfg.eras?.startDays ?? null);
  for (const k of Object.keys(eventMultipliers)) delete eventMultipliers[k];
  for (const [id, e] of Object.entries(cfg.events ?? {})) if (e.pointsMult != null) eventMultipliers[id] = e.pointsMult;
}

export const activeMotd = (s: GameState) => (current.motd && Date.parse(current.motd.until) > s.now ? current.motd.text : null);
export const pendingMail = (s: GameState) => [...(current.mail ?? []), ...(s.inbox ?? [])].filter((m) => Date.parse(m.until) > s.now && !s.mailClaimed.includes(m.id));

export function claimMail(s: GameState, id: string): boolean {
  const m = pendingMail(s).find((x) => x.id === id);
  if (!m) return false;
  applyGrants(s, m.grants);
  s.mailClaimed.push(m.id);
  if (s.inbox) s.inbox = s.inbox.filter((x) => x.id !== m.id);
  log(s, `Mail claimed: ${m.title}.`);
  return true;
}

export async function loadLiveOps(s: GameState, url = '/liveops.json'): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return false;
    applyLiveOps(s, validate(await res.json()));
    return true;
  } catch { return false; }
}
