import './ui/styles.css';
import type { BuildingId } from './data/buildings';
import type { GearSlot } from './data/heroes';
import { EXPEDITIONS } from './data/pve';
import { TROOP_CLASSES, type TroopClass } from './data/troops';
import {
  claimMonthlyCard, claimPassReward, dailyLogin, finishWithGems, freeFinish, healWounded, marchCapacity, sendMarch,
  startBuild, startResearch, startTraining, useSpeedup, type ActionResult,
} from './core/actions';
import { fmtNum, fmtTime } from './core/format';
import { forgeGear, levelUp, recruit, starUp } from './core/heroes';
import { browserStore, load, save } from './core/save';
import { newGame, type GameState } from './core/state';
import { advance } from './core/tick';
import type { StoreCategory } from './monetization/catalog';
import { StoreService } from './monetization/store';
import {
  barracksView, baseView, clampSquad, expeditionsView, heroesView, mapView, researchView, side, storeView, tabs, topbar,
  type Tab, type UiState,
} from './ui/views';

const store = browserStore();
const params = new URLSearchParams(location.search);
let state: GameState = (params.has('fresh') ? null : load(store)) ?? newGame();
const WALL_KEY = 'abysmal-dominion.wall';

// Offline progress: advance by real time elapsed since last session.
try {
  const lastWall = Number(store?.get(WALL_KEY) ?? 0);
  if (lastWall && Date.now() > lastWall) advance(state, state.now + (Date.now() - lastWall));
} catch { /* ignore */ }
dailyLogin(state);

const shop = new StoreService();
shop.onEvent((e) => { if (import.meta.env.DEV) console.debug('[store]', e); });

const ui: UiState = {
  tab: (params.get('tab') as Tab) ?? 'base',
  selectedBuilding: 'obelisk',
  selectedTile: null,
  selectedHero: 'brack',
  storeCat: 'all',
  march: { ironclad: 20, rifleman: 15, sapper: 10 },
  marchHero: '',
  trainCount: { ironclad: 20, rifleman: 20, sapper: 20 },
  selectedExp: EXPEDITIONS[0].id,
  timeScale: Number(params.get('speed') ?? 1) || 1,
  dev: import.meta.env.DEV || params.has('dev'),
};
if (params.get('tile')) ui.selectedTile = params.get('tile');

const app = document.getElementById('app')!;
let toastTimer = 0;
function toast(msg: string, err = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast ${err ? 'err' : ''}`;
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2600);
}
const result = (r: ActionResult, okMsg?: string) => { if (!r.ok) toast(r.reason, true); else if (okMsg) toast(okMsg); };

function render() {
  const scrollY = window.scrollY;
  let main = '';
  switch (ui.tab) {
    case 'base': main = baseView(state, ui); break;
    case 'research': main = researchView(state); break;
    case 'barracks': main = barracksView(state, ui); break;
    case 'heroes': main = heroesView(state, ui); break;
    case 'expeditions': main = expeditionsView(state, ui); break;
    case 'map': main = mapView(state, ui); break;
    case 'store': main = storeView(state, ui, shop); break;
  }
  app.innerHTML = `${topbar(state, ui)}${tabs(ui)}<div class="layout"><main class="main">${main}</main>${side(state)}</div>`;
  window.scrollTo(0, scrollY);
}

/** Cheap per-second refresh of numbers and timers without rebuilding the DOM. */
function refreshLive() {
  document.querySelectorAll<HTMLElement>('[data-res]').forEach((el) => { el.textContent = fmtNum(state.resources[el.dataset.res as keyof GameState['resources']]); });
  document.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => { el.textContent = fmtTime((Number(el.dataset.until) - state.now) / 1000); });
  document.querySelectorAll<HTMLElement>('[data-bar]').forEach((el) => {
    const [a, b] = el.dataset.bar!.split(',').map(Number);
    el.style.width = `${Math.min(100, Math.max(0, ((state.now - a) / (b - a)) * 100))}%`;
  });
}

function persist() {
  save(store, state);
  try { store?.set(WALL_KEY, String(Date.now())); } catch { /* ignore */ }
}

function launch(target: { type: 'expedition' | 'tile'; id: string }) {
  const squad = clampSquad(state, ui.march);
  const before = state.marches.length;
  result(sendMarch(state, target, squad, ui.marchHero || null));
  if (state.marches.length > before) { toast('March launched'); ui.marchHero = ''; }
}

app.addEventListener('click', async (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  const v = el.dataset.v ?? '';
  switch (el.dataset.act) {
    case 'tab': ui.tab = v as Tab; window.scrollTo(0, 0); break;
    case 'timescale': if (!ui.dev) break; ui.timeScale = Number(v); break;
    case 'skip': if (!ui.dev) break; advance(state, state.now + Number(v) * 1000); toast('Advanced the clock by 1 hour'); break;
    case 'selbld': ui.selectedBuilding = v as BuildingId; break;
    case 'build': result(startBuild(state, v as BuildingId)); break;
    case 'research': result(startResearch(state, v)); break;
    case 'train': result(startTraining(state, v as TroopClass, ui.trainCount[v] ?? 20)); break;
    case 'heal': result(healWounded(state)); break;
    case 'speedup': result(useSpeedup(state, v, Number(el.dataset.min))); advance(state, state.now + 1); break;
    case 'gemfinish': result(finishWithGems(state, v)); advance(state, state.now + 1); break;
    case 'freefinish': result(freeFinish(state, v)); advance(state, state.now + 1); break;
    case 'gotostore': ui.tab = 'store'; ui.storeCat = v as StoreCategory; break;
    case 'storecat': ui.storeCat = v as StoreCategory | 'all'; break;
    case 'buy': {
      const r = await shop.purchase(state, v);
      if (r.ok) toast(`Purchased: ${r.sku.name}`); else toast(`Purchase failed: ${r.reason.replace(/_/g, ' ')}`, true);
      break;
    }
    case 'claimmonthly': result(claimMonthlyCard(state), 'Supply card claimed'); break;
    case 'passclaim': result(claimPassReward(state, Number(v), el.dataset.track as 'free' | 'premium'), 'Reward claimed'); break;
    case 'selhero': ui.selectedHero = v; break;
    case 'recruit': case 'recruit10': {
      const n = el.dataset.act === 'recruit10' ? 10 : 1;
      const got: string[] = [];
      for (let i = 0; i < n; i++) { const r = recruit(state); if (r) got.push(r.duplicate ? `${r.hero.name} (+${r.shards} shards)` : `★ ${r.hero.name}`); }
      toast(got.join(' · '));
      break;
    }
    case 'herostar': if (!starUp(state, v)) toast('Not enough shards', true); break;
    case 'herolevel': if (!levelUp(state, v)) toast('Cannot level up', true); break;
    case 'forge': if (!forgeGear(state, v, el.dataset.slot as GearSlot)) toast('Not enough resources', true); break;
    case 'seltile': ui.selectedTile = v; break;
    case 'marchauto': {
      const cap = marchCapacity(state); const total = TROOP_CLASSES.reduce((a, c) => a + state.troops[c], 0) || 1;
      for (const c of TROOP_CLASSES) ui.march[c] = Math.floor((state.troops[c] / total) * Math.min(cap, total));
      break;
    }
    case 'selexp': ui.selectedExp = v; break;
    case 'launchexp': launch({ type: 'expedition', id: v }); break;
    case 'attacktile': launch({ type: 'tile', id: v }); break;
  }
  persist();
  render();
});

app.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement | HTMLSelectElement;
  const kind = el.dataset.input;
  if (!kind) return;
  if (kind === 'train') ui.trainCount[el.dataset.v!] = Number(el.value);
  if (kind === 'march') ui.march[el.dataset.v as TroopClass] = Number(el.value);
  if (kind === 'marchhero') ui.marchHero = el.value;
});
app.addEventListener('change', () => render());

// Main loop: advance the sim with real time × dev clock speed.
let last = performance.now();
let lastSave = 0;
function loop(now: number) {
  const dt = Math.min(5000, now - last);
  last = now;
  const prevMarches = state.marches.map((m) => m.id + m.resolved).join();
  const events = advance(state, state.now + dt * ui.timeScale);
  const marchesChanged = prevMarches !== state.marches.map((m) => m.id + m.resolved).join();
  if (events > 0 || marchesChanged) render();
  else refreshLive();
  if (now - lastSave > 5000) { persist(); lastSave = now; }
  setTimeout(() => requestAnimationFrame(loop), 250);
}
window.addEventListener('beforeunload', persist);
render();
requestAnimationFrame(loop);

// Dev handle for debugging in the console.
if (import.meta.env.DEV) (window as unknown as { ad: unknown }).ad = { get state() { return state; }, reset() { state = newGame(); render(); } };
