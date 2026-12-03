import './ui/styles.css';
import { PLOT_BY_ID } from './data/dome';
import { TROOP_CLASSES, type TroopClass } from './data/troops';
import { RANDOM_COMMANDS, runCommand, sanitizeSquad, type CommandResult } from './core/commands';
import { GameServer, serverConfig } from './net/server';
import { SyncEngine } from './net/sync';
import * as A from './core/actions';
import { armyPower } from './core/combat';
import { expeditionStage } from './data/content';
import { fmtNum, fmtTime } from './core/format';
import { isRecruited, starUpCost } from './core/heroes';
import * as P from './core/progress';
import * as V from './core/pvp';
import { play, setAudio, unlockAudio, type Sfx } from './platform/audio';
import { enableNotifications, schedule as scheduleNotifications } from './platform/notify';
import { setLang, type Lang } from './platform/i18n';
import { loadLiveOps, pendingMail } from './platform/liveops';
import { browserStore, load, save } from './core/save';
import { newGame, type GameState } from './core/state';
import { advance } from './core/tick';
import { SKU_BY_ID, type StoreCategory } from './monetization/catalog';
import { StoreService } from './monetization/store';
import type { Board } from './core/social';
import {
  allianceView, banners, raidsView, barracksView, baseView, clampSquad, eventsView, expeditionView, heroesView, mapView, modalHtml, questsView, researchView,
  side, storeView, tabs, topbar, type Tab, type UiState,
} from './ui/views';

/** Dev tools (clock speed, time skip, console handle) exist only in dev builds or QA builds made with VITE_DEV_TOOLS=1. */
const DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS === '1';
const store = browserStore();
const params = new URLSearchParams(location.search);
/** Server mode: the game server owns the save. Local mode (no server configured, or ?offline): this device does. */
const netCfg = serverConfig(params, import.meta.env);
const SAVE_KEY = netCfg ? 'abysmal-dominion.server-cache' : undefined;
let state: GameState = (params.has('fresh') ? null : load(store, SAVE_KEY)) ?? newGame();
const WALL_KEY = 'abysmal-dominion.wall';

if (!netCfg) try {
  const lastWall = Number(store?.get(WALL_KEY) ?? 0);
  if (lastWall && Date.now() > lastWall) advance(state, state.now + (Date.now() - lastWall));
} catch { /* ignore */ }

const shop = new StoreService();
shop.onEvent((e) => { if (import.meta.env.DEV) console.debug('[store]', e); });

const ui: UiState = {
  tab: (params.get('tab') as Tab) ?? 'base', selectedPlot: 'p_obelisk', selectedTile: null, selectedHero: 'brack', storeCat: 'all',
  march: { ironclad: 20, rifleman: 15, sapper: 10 }, marchHero: '', selectedTarget: null, trainCount: { ironclad: 10, rifleman: 10, sapper: 10 }, board: 'power',
  modal: null, timeScale: DEV_TOOLS && !netCfg ? Number(params.get('speed') ?? 1) || 1 : 1, dev: DEV_TOOLS && !netCfg && params.has('dev'),
  net: netCfg ? { status: 'connecting', boards: {} } : null,
};

if (!state.introSeen && !netCfg) { ui.modal = { kind: 'intro' }; state.introSeen = true; }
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
const result = (r: { ok: boolean; reason?: string }, okMsg?: string) => { if (!r.ok) toast(r.reason ?? 'Not possible', true); else if (okMsg) toast(okMsg); };

const sync = netCfg ? new SyncEngine(new GameServer(netCfg), {
  getState: () => state,
  setState: (s) => { state = s; },
  onStatus: (st, detail) => { if (ui.net) { const was = ui.net.status; ui.net.status = st; if (st === 'offline' && was !== 'offline') toast(`Offline — ${detail ?? 'retrying'}. Progress will sync when the server is back.`, true); else if (st === 'online' && was === 'offline') toast('Reconnected'); render(); } },
  onRejected: (_c, reason) => toast(`Server: ${reason}`, true),
}) : null;

/** Run a game command: locally in offline mode; optimistically or authoritatively through the server otherwise. */
async function exec(t: string, ...a: unknown[]): Promise<CommandResult> {
  const cmd = { t, a };
  if (!sync) return runCommand(state, cmd);
  return RANDOM_COMMANDS.has(t) ? sync.authoritative(cmd) : sync.submit(cmd);
}

/** Store purchases. Free/gem SKUs are commands; real-money ones charge the platform, then the server verifies the receipt. */
async function buy(ref: string): Promise<{ ok: boolean; reason?: string; name?: string }> {
  const skuId = ref.startsWith('sku:') ? ref.slice(4) : ref;
  const sku = SKU_BY_ID[skuId];
  if (sku && sku.price.kind !== 'real') return exec('buy', skuId);
  if (!sync) return sku ? shop.purchase(state, skuId) : shop.purchaseOffer(state, ref);
  const charged = await shop.chargeOnly(state, ref);
  if (!charged.ok) return charged;
  return sync.purchase(ref, shop.providerId, charged.receiptId);
}

async function refreshBoard() {
  if (!sync || !ui.net || (ui.board !== 'power' && ui.board !== 'obelisk')) return;
  try { const b = await sync.leaderboard(ui.board); ui.net.boards[ui.board] = { rows: b.rows, you: b.you }; render(); } catch { /* keep simulated board */ }
}

function badgeCounts() {
  const idleBuilder = state.queues.build.length < A.builderSlots(state);
  const canBuildSomething = A.unlockedPlots(state).some((p) => (state.plots[p.id].building ?? p.fixed) && A.buildCheck(state, p.id).ok);
  const heroActions = Object.entries(state.heroes).filter(([, h]) => isRecruited(h) && starUpCost(h!) != null && h!.shards + state.universalShards >= starUpCost(h!)!).length;
  const storeClaims = (A.canClaimCard(state, 'basic') ? 1 : 0) + (A.canClaimCard(state, 'elite') ? 1 : 0) + (state.purchases.some((p) => p.sku === 'vip_daily_free' && Math.floor(p.at / 86400000) === Math.floor(state.now / 86400000)) ? 0 : 1);
  const next = expeditionStage(state.expedition.stage + 1);
  const expeditionReady = A.homePower(state) >= armyPower(next.enemy, { tier: next.tier, attackPct: 0, defensePct: 0, hpPct: 0 }) || A.idleLoot(state).hours >= 2;
  const bountiesOpen = A.activeBounties(state).filter((b) => !state.bounties.done.includes(b.id)).length;
  const b = { ...P.badges(state, { canBuildSomething, idleBuilder, heroActions, storeClaims, expeditionReady, arenaLeft: A.arenaAttemptsLeft(state), bountiesOpen }), raids: state.pvp.incoming && !V.protectedNow(state) ? 1 : 0 };
  b.quests += pendingMail(state).length;
  return b;
}

function popQueuedOffer() {
  if (ui.modal) return;
  while (state.popups.queue.length) {
    const id = state.popups.queue.shift()!;
    const o = state.offers.find((x) => x.id === id && !x.purchased && x.expiresAt > state.now);
    if (o) { ui.modal = { kind: 'offer', id }; shop.trackShown(o); return; }
  }
}

function render() {
  const scrollY = window.scrollY;
  popQueuedOffer();
  let main = '';
  switch (ui.tab) {
    case 'base': main = baseView(state, ui); break;
    case 'quests': main = questsView(state, ui); break;
    case 'events': main = eventsView(state); break;
    case 'expedition': main = expeditionView(state, ui); break;
    case 'heroes': main = heroesView(state, ui); break;
    case 'barracks': main = barracksView(state, ui); break;
    case 'research': main = researchView(state); break;
    case 'map': main = mapView(state, ui); break;
    case 'alliance': main = allianceView(state, ui); break;
    case 'raids': main = raidsView(state, ui); break;
    case 'store': main = storeView(state, ui, shop); break;
  }
  app.innerHTML = `${topbar(state, ui)}${banners(state, ui)}${tabs(state, ui, badgeCounts())}<div class="layout"><main class="main">${main}</main>${side(state)}</div>${modalHtml(state, ui, shop)}`;
  window.scrollTo(0, scrollY);
}

function refreshLive() {
  document.querySelectorAll<HTMLElement>('[data-res]').forEach((el) => { el.textContent = fmtNum(state.resources[el.dataset.res as keyof GameState['resources']]); });
  document.querySelectorAll<HTMLElement>('[data-stamina]').forEach((el) => { el.textContent = String(Math.floor(state.stamina)); });
  document.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => { el.textContent = fmtTime(Math.max(0, Number(el.dataset.until) - state.now) / 1000); });
  document.querySelectorAll<HTMLElement>('[data-bar]').forEach((el) => {
    const [a, b] = el.dataset.bar!.split(',').map(Number);
    el.style.width = `${Math.min(100, Math.max(0, ((state.now - a) / (b - a)) * 100))}%`;
  });
}

function persist() {
  save(store, state, SAVE_KEY);
  try { store?.set(WALL_KEY, String(Date.now())); } catch { /* ignore */ }
}

async function launch(target: { type: 'beast' | 'tile'; id: string }) {
  const r = await exec('march', target.type, target.id, sanitizeSquad(state, clampSquad(state, ui.march)), ui.marchHero || '');
  result(r, 'March launched');
  if (r.ok) ui.marchHero = '';
}
const battle = (r: CommandResult) => { if (!r.ok) toast(r.reason ?? 'Not possible', true); else { ui.modal = { kind: 'report' }; play(r.won ? 'win' : 'lose'); } };
const purchased = (r: { ok: boolean; reason?: string; name?: string }) => { if (r.ok) play('coin'); toast(r.ok ? `Purchased: ${r.name ?? ''}` : `Purchase failed: ${(r.reason ?? '').replace(/_/g, ' ')}`, !r.ok); return r.ok; };

app.addEventListener('click', async (ev) => {
  const target = ev.target as HTMLElement;
  const el = target.closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (el.classList.contains('modal-back') && target.closest('[data-stop]')) return;
  const v = el.dataset.v ?? '';
  unlockAudio();
  const act = el.dataset.act!;
  const SFX: Record<string, Sfx> = { build: 'build', buildnew: 'build', research: 'build', train: 'build', claimquest: 'claim', chapterchest: 'complete', claimdaily: 'claim', dailymilestone: 'claim', claimlogin: 'claim', supply: 'claim', eventclaim: 'claim', claimidle: 'claim', claimcard: 'claim', passclaim: 'claim', beaconfree: 'claim' };
  play(SFX[act] ?? 'click');
  switch (act) {
    case 'tab': ui.tab = v as Tab; window.scrollTo(0, 0); if (v === 'alliance') void refreshBoard(); break;
    case 'timescale': if (ui.dev) ui.timeScale = Number(v); break;
    case 'skip': if (ui.dev && !sync) { advance(state, state.now + Number(v) * 1000); toast('Advanced the clock by 1 hour'); } break;
    case 'selplot': ui.selectedPlot = v; break;
    case 'selplotgo': ui.tab = 'base'; if (PLOT_BY_ID[v]) ui.selectedPlot = v; break;
    case 'build': result(await exec('build', v)); break;
    case 'buildnew': result(await exec('buildnew', v, el.dataset.b)); break;
    case 'preview': ui.modal = { kind: 'preview' }; break;
    case 'settings': ui.modal = { kind: 'settings', canInstall: !!installPrompt }; break;
    case 'install': if (installPrompt) { void installPrompt.prompt(); installPrompt = null; ui.modal = null; } break;
    case 'closemodal': if (ui.modal?.kind === 'intro' && sync) void exec('intro'); ui.modal = null; break;
    case 'closemodal-selob': ui.modal = null; ui.tab = 'base'; ui.selectedPlot = 'p_obelisk'; break;
    case 'openoffer': ui.modal = { kind: 'offer', id: v }; break;
    case 'odds': ui.modal = { kind: 'odds' }; break;
    case 'research': result(await exec('research', v)); break;
    case 'train': result(await exec('train', v, Math.floor(ui.trainCount[v] ?? 10))); break;
    case 'heal': result(await exec('heal')); break;
    case 'speedup': result(await exec('speedup', v, Math.floor(Number(el.dataset.min)))); break;
    case 'gemfinish': result(await exec('gemfinish', v)); break;
    case 'freefinish': result(await exec('freefinish', v)); break;
    case 'help': result(await exec('help', v), 'Alliance help requested'); break;
    case 'gotostore': ui.tab = 'store'; ui.storeCat = v as StoreCategory; break;
    case 'storecat': ui.storeCat = v as StoreCategory | 'all'; break;
    case 'buy': purchased(await buy(v)); break;
    case 'buyoffer': if (purchased(await buy(v))) ui.modal = null; break;
    case 'claimcard': result(await exec('claimcard', v), 'Supply card claimed'); break;
    case 'passclaim': result(await exec('passclaim', Number(v), el.dataset.track), 'Reward claimed'); break;
    case 'equipskin': result(await exec('equipskin', v), 'Dome skin equipped'); break;
    case 'selhero': ui.selectedHero = v; break;
    case 'recruit': {
      const r = await exec('recruit', v, Number(el.dataset.n ?? 1));
      const results = r.recruits ?? [];
      if (results.length) { ui.modal = { kind: 'recruit', results }; play(results.some((x) => x.rarity === 'mythic') ? 'sparkle' : 'claim'); } else result(r);
      break;
    }
    case 'beaconfree': if ((await exec('beaconfree')).ok) toast('Free Silver Key claimed'); break;
    case 'herostar': result(await exec('herostar', v)); break;
    case 'herolevel': result(await exec('herolevel', v)); break;
    case 'skillup': result(await exec('skillup', v, Number(el.dataset.i))); break;
    case 'gear': { const r = await exec('gear', v, el.dataset.slot); toast(r.ok ? r.name ?? 'Gear upgraded' : r.reason ?? 'Not enough materials', !r.ok); break; }
    case 'claimquest': if ((await exec('claimquest', v)).ok) toast('Quest reward claimed'); break;
    case 'chapterchest': if ((await exec('chapterchest')).ok) toast('Chapter chest opened!'); break;
    case 'claimmail': if ((await exec('claimmail', v)).ok) toast('Mail claimed'); break;
    case 'claimdaily': await exec('claimdaily', v); break;
    case 'dailymilestone': if ((await exec('dailymilestone', Number(v))).ok) toast('Activity chest opened'); break;
    case 'claimlogin': if ((await exec('claimlogin')).ok) toast(`Login reward claimed — Day ${state.login.streak}`); break;
    case 'supply': if ((await exec('supply')).ok) toast('Supply drop opened'); break;
    case 'eventclaim': if ((await exec('eventclaim', v, Number(el.dataset.i))).ok) toast('Event reward claimed'); break;
    case 'bounty': battle(await exec('bounty', v)); break;
    case 'expfight': battle(await exec('expfight')); break;
    case 'claimidle': if ((await exec('claimidle')).ok) toast('Idle loot collected'); break;
    case 'arena': battle(await exec('arena', Number(v))); break;
    case 'board': ui.board = v as Board; void refreshBoard(); break;
    case 'seltile': ui.selectedTile = v; break;
    case 'beast': await launch({ type: 'beast', id: v }); break;
    case 'attacktile': await launch({ type: 'tile', id: v }); break;
    case 'seltarget': ui.selectedTarget = v; break;
    case 'scout': result(await exec('scout', v), 'Scout report in'); break;
    case 'raid': { const r = await exec('raid', v, sanitizeSquad(state, clampSquad(state, ui.march)), ui.marchHero || ''); result(r, 'Raid launched'); if (r.ok) ui.marchHero = ''; break; }
    case 'relocate': result(await exec('relocate', v || ''), 'Dome relocated'); break;
    case 'marchauto': {
      const cap = A.marchCapacity(state); const total = TROOP_CLASSES.reduce((a, c) => a + state.troops[c], 0) || 1;
      for (const c of TROOP_CLASSES) ui.march[c] = Math.floor((state.troops[c] / total) * Math.min(cap, total));
      ui.marchHero = A.bestHero(state) && !A.heroBusy(state, A.bestHero(state)!) ? A.bestHero(state)! : '';
      break;
    }
  }
  advance(state, state.now);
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
  if (kind === 'sfx') setAudio({ sfx: (el as HTMLInputElement).checked });
  if (kind === 'music') setAudio({ music: (el as HTMLInputElement).checked });
  if (kind === 'notify') void enableNotifications((el as HTMLInputElement).checked).then((on) => { (el as HTMLInputElement).checked = on; if (!on) toast('Notifications are blocked in this browser', true); });
  if (kind === 'lang') { setLang(el.value as Lang); render(); }
  const b = el.parentElement?.querySelector('b'); if (b && kind !== 'marchhero') b.textContent = el.value;
});
app.addEventListener('change', () => render());

let last = performance.now(), lastSave = 0, lastRender = 0, lastHeardLog = state.now;
function loop(now: number) {
  const dt = Math.min(5000, now - last);
  last = now;
  const prev = state.marches.map((m) => m.id + m.resolved).join() + state.popups.queue.length + state.log.length;
  const events = advance(state, state.now + dt * ui.timeScale);
  sync?.tick(Date.now());
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i];
    if (l.at <= lastHeardLog) continue;
    if (/marching on your dome|Abyssal Surge hits|Cold Current/i.test(l.text)) play('alarm');
    else if (/reached Lv|ready\.|Research complete|research complete/i.test(l.text)) play('complete');
  }
  lastHeardLog = state.log[0]?.at ?? lastHeardLog;
  const changed = prev !== state.marches.map((m) => m.id + m.resolved).join() + state.popups.queue.length + state.log.length;
  const interacting = document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'SELECT';
  if ((events > 0 || changed || now - lastRender > 15000) && !interacting) { render(); lastRender = now; } else refreshLive();
  if (now - lastSave > 5000) { persist(); lastSave = now; }
  setTimeout(() => requestAnimationFrame(loop), 250);
}
window.addEventListener('beforeunload', persist);
document.addEventListener('visibilitychange', () => { persist(); scheduleNotifications(state, 0); });

// PWA: offline shell + install prompt (production only, so dev reloads stay fresh).
let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e as typeof installPrompt; });
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* non-fatal */ });
render();
requestAnimationFrame(loop);
void loadLiveOps(state).then((ok) => { if (ok) render(); });
if (sync) void sync.start().then((ok) => {
  if (ok && !state.introSeen) ui.modal = { kind: 'intro' };
  render();
});

if (DEV_TOOLS) (window as unknown as { ad: unknown }).ad = {
  get state() { return state; }, set state(s: GameState) { state = s; },
  render, ui, reset() { state = newGame(); render(); },
};
