/**
 * Commander & Dome customization: the commander's name, the dome's name, the Nameplate / Badge Frame round the
 * dome's label, and Dome Skins bought with Crystals. Everything here is cosmetic and lives in the save, so the
 * Trench Map pin, the profile, the Ghost Veil menu and combat reports all read the same values.
 */
import { isCreator, isCreatorSkin } from './creator';
import { BADGE_BY_ID, BADGE_FRAMES, DEFAULT_BADGE, type BadgeFrame } from '../data/cosmetics';
import { DOME_SKINS, SKIN_BY_ID, type DomeSkin } from '../data/dome';
import { validName } from './moderation';
import { log, type GameState } from './state';

export const NAME_MIN = 3, NAME_MAX = 18;
/** The naming rule, worded once for every place a name can be edited. */
export const NAME_RULE = `${NAME_MIN}–${NAME_MAX} characters: letters, numbers and spaces`;
export const DEFAULT_DOME_NAME = 'Home Dome';

export type ProfileResult = { ok: true; name?: string } | { ok: false; reason: string };
const fail = (reason: string): ProfileResult => ({ ok: false, reason });

/** The Magma Core's level, read straight from the plot (core/economy.ts imports too much for the game server's cold start). */
const coreLevel = (s: GameState) => s.plots?.p_magmacore?.level ?? 1;

// ---------------- Names ----------------
/** The placeholder a new save starts with. On a game server nobody keeps it: every commander gets a callsign of their own. */
export const DEFAULT_COMMANDER = 'Commander';
/** Two names are the same name when these match: case and outer spaces do not count. The display keeps the chosen casing. */
export const nameKey = (name: unknown) => `${name ?? ''}`.trim().toLowerCase();
export const NAME_TAKEN = 'That name is already taken on this server';
const CALLSIGNS = ['Fathom', 'Hadal', 'Benthic', 'Riptide', 'Nautilus', 'Abyss', 'Trench', 'Brine', 'Kelp', 'Sonar', 'Leviathan', 'Undertow', 'Maelstrom', 'Pelagic', 'Coral', 'Tidal'];
const hash = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const code = (n: number) => (n % 46656).toString(36).toUpperCase().padStart(3, '0');
/** A deep-sea callsign nobody in `taken` (name keys) holds, e.g. `Fathom-7KQ`. The same `seed` gives the same first choice. */
export function uniqueCallsign(seed: string, taken: ReadonlySet<string>): string {
  const h = hash(seed);
  for (let i = 0; ; i++) {
    const name = `${CALLSIGNS[(h + i * 7) % CALLSIGNS.length]}-${code((h >>> 4) + i * 7919)}${i >= 200 ? i : ''}`;
    if (!taken.has(nameKey(name))) return name;
  }
}
/** Up to three free names close to the one that was refused. */
export function suggestNames(want: string, taken: ReadonlySet<string>): string[] {
  const out: string[] = [], h = hash(nameKey(want));
  for (let i = 0; out.length < 3 && i < 60; i++) {
    const tail = i < 3 ? `${(h + i * 37) % 90 + 10}` : `-${code(h + i * 7919)}`;
    const name = `${want.slice(0, NAME_MAX - tail.length).trim()}${tail}`;
    if (!taken.has(nameKey(name)) && !out.includes(name) && validName(name, NAME_MIN, NAME_MAX).ok) out.push(name);
  }
  return out;
}
/**
 * Rename the commander. On a game server the request carries every other commander's name (`sector.names`, stamped
 * by the server from the world registry), and a name someone else holds is refused with free alternatives.
 */
export function setCommanderName(s: GameState, raw: unknown): ProfileResult {
  const v = validName(raw, NAME_MIN, NAME_MAX);
  if (!v.ok) return fail(v.reason);
  const names = s.sector?.names;
  if (names && nameKey(v.value) !== nameKey(s.commander)) {
    const taken = new Set(names);
    taken.add(nameKey(DEFAULT_COMMANDER));
    if (taken.has(nameKey(v.value))) { const alt = suggestNames(v.value, taken); return fail(`${NAME_TAKEN}${alt.length ? `. Try ${alt.join(', ')}` : ''}`); }
  }
  s.commander = v.value;
  return { ok: true, name: v.value };
}
export function setDomeName(s: GameState, raw: unknown): ProfileResult {
  const v = validName(raw, NAME_MIN, NAME_MAX);
  if (!v.ok) return fail(v.reason);
  s.domeName = v.value;
  return { ok: true, name: v.value };
}
/** The dome's name as shown everywhere (older saves have none). */
export const domeName = (s: GameState) => s.domeName || DEFAULT_DOME_NAME;
/** Your Covenant tag, as it reads on the nameplate. */
/** The Covenant tag you wear: none until you join or found a Covenant. */
export const playerTag = (s: GameState) => (s.pact?.tag ?? (s.covenant?.id ? s.covenant.tag : ''));
/** `[TAG] Dome Name`, as plain text (reports, logs). */
export const domeLabel = (s: GameState) => `${playerTag(s) ? `[${playerTag(s)}] ` : ''}${domeName(s)}`;

// ---------------- Badge frames ----------------
/** A frame is yours when it is a starter, when its Magma Core level is reached, or once it was bought or granted. */
export function badgeOwned(s: GameState, id: string): boolean {
  const b = BADGE_BY_ID[id];
  if (!b) return false;
  if (b.unlock.kind === 'starter') return true;
  if (b.unlock.kind === 'core' && coreLevel(s) >= b.unlock.level) return true;
  return (s.badges?.owned ?? []).includes(id);
}
export const equippedBadge = (s: GameState): BadgeFrame => {
  const id = s.badges?.equipped;
  return id && badgeOwned(s, id) ? BADGE_BY_ID[id] : BADGE_BY_ID[DEFAULT_BADGE];
};
/** What stands between the commander and a frame, in a few words. */
export function badgeRequirement(b: BadgeFrame): string {
  switch (b.unlock.kind) {
    case 'starter': return 'Starter';
    case 'core': return `Magma Core Lv ${b.unlock.level}`;
    case 'crystals': return `${b.unlock.cost.toLocaleString('en-US')} Crystals`;
    case 'store': return 'Tidecaller Pack';
    case 'exclusive': return 'Enforcer exclusive';
  }
}
export function unlockBadge(s: GameState, id: string): ProfileResult {
  const b = BADGE_BY_ID[id];
  if (!b) return fail('Unknown badge frame');
  if (badgeOwned(s, id)) return fail('Already unlocked');
  if (b.unlock.kind !== 'crystals') return fail(b.unlock.kind === 'core' ? `Unlocks at Magma Core Lv ${b.unlock.level}` : 'This frame cannot be bought');
  if (s.crystals < b.unlock.cost) return fail(`Needs ${b.unlock.cost.toLocaleString('en-US')} Crystals`);
  s.crystals -= b.unlock.cost;
  s.badges.owned.push(id);
  log(s, `Nameplate frame unlocked: ${b.name}.`);
  return { ok: true, name: b.name };
}
export function equipBadge(s: GameState, id: string): ProfileResult {
  if (!BADGE_BY_ID[id]) return fail('Unknown badge frame');
  if (!badgeOwned(s, id)) return fail('Badge frame not unlocked');
  s.badges.equipped = id;
  return { ok: true, name: BADGE_BY_ID[id].name };
}

// ---------------- Dome skins ----------------
/** Buy a Crystal-priced Dome Skin (store and pass skins keep their own routes). */
export function unlockSkin(s: GameState, id: string): ProfileResult {
  const sk: DomeSkin | undefined = SKIN_BY_ID[id];
  if (!sk) return fail('Unknown dome skin');
  if (s.skins.owned.includes(id)) return fail('Already unlocked');
  if (sk.source !== 'crystals' || !sk.crystals) return fail('This skin cannot be bought with Crystals');
  if (s.crystals < sk.crystals) return fail(`Needs ${sk.crystals.toLocaleString('en-US')} Crystals`);
  s.crystals -= sk.crystals;
  s.skins.owned.push(id);
  log(s, `Dome skin unlocked: ${sk.name}.`);
  return { ok: true, name: sk.name };
}
/** The skin the dome wears (falls back to the standard one if the save names a skin that no longer exists). */
export const equippedSkin = (s: GameState): DomeSkin => (isCreatorSkin(s.skins.equipped) && !isCreator(s) ? SKIN_BY_ID.default : SKIN_BY_ID[s.skins.equipped] ?? SKIN_BY_ID.default);

/** Unlock every frame and skin, exclusives included (owner tools). Returns how many were new. */
export function unlockAllCosmetics(s: GameState): number {
  let n = 0;
  for (const b of BADGE_FRAMES) if (!s.badges.owned.includes(b.id)) { s.badges.owned.push(b.id); n++; }
  for (const sk of DOME_SKINS) if (sk.source !== 'creator' && !s.skins.owned.includes(sk.id)) { s.skins.owned.push(sk.id); n++; }
  return n;
}
