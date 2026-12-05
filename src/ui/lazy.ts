/**
 * Screens that load on first use, each as its own chunk: the Store, and the screens off the Dominion (ui/screens.ts).
 * Rendering is synchronous, so a view asks for its module with `lazyHtml`; until the module has arrived that returns
 * a small loading panel and starts the fetch, and `onLazyReady` (the app's render) runs when it lands.
 */
interface Mods { store: typeof import('./storeview'); screens: typeof import('./screens') }
export type LazyKey = keyof Mods;
const loaders: { [K in LazyKey]: () => Promise<Mods[K]> } = { store: () => import('./storeview'), screens: () => import('./screens') };
export const lazy: Partial<Mods> = {};
const status: Record<LazyKey, 'idle' | 'loading' | 'failed'> = { store: 'idle', screens: 'idle' };
let ready: () => void = () => undefined;
export function onLazyReady(f: () => void) { ready = f; }

/** True once a view has asked for the module: only then is a failed fetch worth showing. */
const wanted: Record<LazyKey, boolean> = { store: false, screens: false };

/**
 * Fetch a module (once). A background warm-up that fails stays quiet and is tried again when a view asks; a fetch
 * a view is waiting on reports the failure, and `retry` (the panel's button) tries again.
 */
export function loadLazy<K extends LazyKey>(k: K, retry = false): Promise<void> {
  if (lazy[k] || status[k] === 'loading' || (status[k] === 'failed' && !retry)) return Promise.resolve();
  status[k] = 'loading';
  return loaders[k]().then((m) => { lazy[k] = m; status[k] = 'idle'; ready(); }, () => { status[k] = wanted[k] ? 'failed' : 'idle'; if (wanted[k]) ready(); });
}

/** The view if its module is loaded; otherwise a loading (or could-not-load) panel, and the fetch is started. */
export function lazyHtml<K extends LazyKey>(k: K, view: (m: Mods[K]) => string): string {
  const m = lazy[k];
  if (m) return view(m);
  wanted[k] = true;
  if (status[k] === 'failed') return `<div class="lazy-wait" role="alert"><b>Could not load this screen</b><span>Check your connection and try again.</span><button class="btn sm" data-act="lazyretry" data-v="${k}">Retry</button></div>`;
  void loadLazy(k);
  return '<div class="lazy-wait" role="status"><span class="btn-spin" aria-hidden="true"></span>Loading…</div>';
}
