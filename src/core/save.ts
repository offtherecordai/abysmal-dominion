import { SAVE_VERSION, newGame, type GameState } from './state';

const KEY = 'abysmal-dominion.save';

/** Storage is abstracted so the same code serves browser localStorage, tests, or a cloud save API. */
export interface SaveStore { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }

export const browserStore = (): SaveStore | null => {
  try {
    const ls = globalThis.localStorage;
    ls.getItem('__probe');
    return { get: (k) => ls.getItem(k), set: (k, v) => ls.setItem(k, v), remove: (k) => ls.removeItem(k) };
  } catch { return null; }
};

export function serialize(state: GameState): string { return JSON.stringify(state); }

export function deserialize(json: string): GameState | null {
  try {
    const s = JSON.parse(json) as GameState;
    if (!s || typeof s !== 'object' || s.version !== SAVE_VERSION) return null;
    return migrate(s);
  } catch { return null; }
}

/** Fill any fields added after a save was written. */
function migrate(s: GameState): GameState {
  const base = newGame(s.createdAt);
  return { ...base, ...s, introSeen: (s as Partial<GameState>).introSeen ?? true, pvp: { ...base.pvp, ...((s as Partial<GameState>).pvp ?? { peaceUntil: s.now + 3 * 86_400_000 }) }, plots: { ...base.plots, ...s.plots }, research: { ...base.research, ...s.research }, stats: { ...base.stats, ...s.stats } };
}

export function load(store: SaveStore | null, key = KEY): GameState | null {
  const raw = store?.get(key);
  return raw ? deserialize(raw) : null;
}
export function save(store: SaveStore | null, state: GameState, key = KEY) {
  try { store?.set(key, serialize(state)); } catch { /* quota / private mode — keep playing */ }
}
export function wipe(store: SaveStore | null) { try { store?.remove(KEY); } catch { /* ignore */ } }
