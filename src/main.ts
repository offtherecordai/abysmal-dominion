import '@fontsource/oswald/latin-500.css';
import '@fontsource/oswald/latin-600.css';
import '@fontsource/oswald/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import './ui/styles.css';
import { PLOT_BY_ID } from './data/dome';
import { TROOP_CLASSES, type TroopClass } from './data/troops';
import { RANDOM_COMMANDS, runCommand, sanitizeSquad, type CommandResult } from './core/commands';
import { GameServer, serverConfig } from './net/server';
import { SyncEngine } from './net/sync';
import * as A from './core/actions';
import { armyPower } from './core/combat';
import * as E from './core/economy';
import { expeditionStage } from './data/content';
import { fmtCompact, fmtNum, fmtTime } from './core/format';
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
import { tintWarmEmoji } from './ui/html';
import type { GearSlot } from './data/heroes';
import { bindSeaMap, locateIntel, mountSeaMap, refreshSeaMap } from './ui/seamap';
import {
  alertRail, allianceView, bottomDock, hudTop, queuesDrawer, questPill, raidsView, barracksView, baseView, clampSquad, eventsView, expeditionView, heroesView, mapView, modalHtml, questsView, researchView,
  storeView, type ChatMsg, type Intel, type NetUi, type RealTarget, type Tab, type UiState,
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
  tab: (params.get('tab') as Tab) ?? 'base', selectedPlot: 'p_obelisk', selectedTile: null, selectedHero: 'rory', storeCat: 'all',
  march: { ironclad: 20, rifleman: 15, sapper: 10 }, marchHero: '', selectedTarget: null, trainCount: { ironclad: 10, rifleman: 10, sapper: 10 }, board: 'power',
  modal: null, timeScale: DEV_TOOLS && !netCfg ? Number(params.get('speed') ?? 1) || 1 : 1, dev: DEV_TOOLS && !netCfg && params.has('dev'),
  net: netCfg ? { status: 'connecting', boards: {}, targets: null, intel: {}, alliances: null, chat: { channel: 'world', messages: [] } } : null,
  forms: { rename: '', alliName: '', alliTag: '', chat: '' },
};

if (!state.introSeen && !netCfg) { ui.modal = { kind: 'intro' }; state.introSeen = true; }
const app = document.getElementById('app')!;
let toastTimer = 0;
function toast(msg: string, err = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast ${err ? 'err' : ''}`;
  el.textContent = msg;
  tintWarmEmoji(el);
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

/** Server-mode helpers: every call reports failures as a toast instead of throwing. */
async function net<T>(id: string, payload: unknown = {}): Promise<T | null> {
  if (!sync) return null;
  try { return await sync.call<T>(id, payload); } catch (e) { toast(e instanceof Error ? e.message : 'Server error', true); return null; }
}
type Res = { result?: { ok: boolean; reason?: string } };
type AlliRes = Res & { mine: NonNullable<NetUi['alliances']>['mine']; open: NonNullable<NetUi['alliances']>['open'] };
async function loadTargets() { const r = await net<{ targets: RealTarget[] }>('ad_targets'); if (r && ui.net) { ui.net.targets = r.targets; render(); } }
async function loadAlliances() { const r = await net<AlliRes>('ad_alliances'); if (r && ui.net) { ui.net.alliances = { mine: r.mine, open: r.open }; if (!r.mine && ui.net.chat.channel === 'alliance') ui.net.chat.channel = 'world'; render(); } }
async function loadChat() {
  if (!ui.net || ui.net.chat.channel === 'system' || (ui.net.chat.channel === 'alliance' && !ui.net.alliances?.mine)) return;
  const r = await net<{ messages: ChatMsg[] }>('ad_chat_list', { channel: ui.net.chat.channel });
  if (r && ui.net) { ui.net.chat.messages = r.messages; render(); }
}
async function alliAction(id: string, payload: unknown, okMsg: string) {
  const r = await net<AlliRes>(id, payload);
  if (!r || !ui.net) return;
  ui.net.alliances = { mine: r.mine, open: r.open };
  if (r.result?.ok) { toast(okMsg); ui.forms.alliName = ''; ui.forms.alliTag = ''; } else toast(r.result?.reason ?? 'Not possible', true);
  if (!r.mine) ui.net.chat.channel = 'world';
  void loadChat();
}
async function sendChat() {
  if (!ui.net || ui.net.chat.channel === 'system' || !ui.forms.chat.trim()) return;
  const r = await net<{ messages: ChatMsg[] }>('ad_chat_send', { channel: ui.net.chat.channel, text: ui.forms.chat });
  if (r && ui.net) { ui.net.chat.messages = r.messages; ui.forms.chat = ''; }
  render();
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

/**
 * Scroll positions of the few regions allowed to scroll (list bodies, the city view, drawers), keyed by their data-keep name.
 * The page itself never scrolls: #app is a locked 100dvh flex column.
 */
const scrollMemo = new Map<string, { l: number; t: number }>();
const forgetPaneScroll = () => { scrollMemo.delete('pane'); scrollMemo.delete('sheet'); };
/** Plot the city view should pan to on the next render (tutorial GO, alerts). */
let centerCityOn: string | null = null;
let cityDragged = false;

/** Plot whose building sheet the city was last panned for, so the sheet only pans once per selection. */
let sheetFitFor: string | null = null;
function centerCity(city: HTMLElement, plotId: string, smooth: boolean) {
  const btn = city.querySelector<HTMLElement>(`[data-act="selplot"][data-v="${plotId}"]`);
  if (!btn) return;
  const r = btn.getBoundingClientRect(), c = city.getBoundingClientRect();
  // With the building sheet up, centre the structure in the strip of city still visible above the sheet
  // (its resting height: it may still be sliding in). A pad's sprite stands above the pad, so aim a little higher.
  const sheet = app.querySelector<HTMLElement>('.bsheet');
  const visible = sheet ? Math.max(80, city.clientHeight - sheet.offsetHeight) : city.clientHeight;
  const aim = r.top + r.height / 2 - (btn.classList.contains('pad') && btn.classList.contains('built') ? r.height * 0.6 : 0);
  const left = city.scrollLeft + r.left - c.left + r.width / 2 - city.clientWidth / 2;
  const top = city.scrollTop + aim - c.top - (sheet ? visible / 2 : city.clientHeight * 0.45);
  city.scrollTo({ left, top, behavior: smooth ? 'smooth' : 'auto' });
}

function render() {
  const stripX = app.querySelector('.hs-strip')?.scrollLeft;
  app.querySelectorAll<HTMLElement>('[data-keep]').forEach((el) => scrollMemo.set(el.dataset.keep!, { l: el.scrollLeft, t: el.scrollTop }));
  popQueuedOffer();
  const badges = badgeCounts();
  let main = '';
  switch (ui.tab) {
    case 'base': main = baseView(state, ui, badges); break;
    case 'quests': main = questsView(state, ui); break;
    case 'events': main = eventsView(state, ui); break;
    case 'expedition': main = expeditionView(state, ui); break;
    case 'heroes': main = heroesView(state, ui); break;
    case 'barracks': main = barracksView(state, ui); break;
    case 'research': main = researchView(state, ui); break;
    case 'map': main = mapView(state, ui); break;
    case 'alliance': main = allianceView(state, ui); break;
    case 'raids': main = raidsView(state, ui); break;
    case 'store': main = storeView(state, ui, shop); break;
  }
  // Keep keyboard focus (and the caret) in text fields across re-renders, e.g. while chat refreshes.
  const focused = document.activeElement as HTMLInputElement | null;
  const focusKey = focused?.dataset?.input && focused.type === 'text' ? focused.dataset.input : null;
  const caret = focusKey ? [focused!.selectionStart, focused!.selectionEnd] as const : null;
  const withQueues = ui.tab === 'base' || ui.tab === 'map';
  app.innerHTML = `${hudTop(state, ui)}
    <div class="screen-wrap tab-${ui.tab}"><main class="screen screen-${ui.tab}">${main}</main>
      ${alertRail(state, ui)}${ui.sheet && ui.tab === 'base' ? '' : questPill(state, ui)}${withQueues ? queuesDrawer(state, ui) : ''}</div>
    ${bottomDock(state, ui, badges)}${modalHtml(state, ui, shop)}`;
  tintWarmEmoji(app);
  // Building sheet: leave room to pan the city's bottom row clear of it (set before scroll positions are restored).
  const city = ui.tab === 'base' ? app.querySelector<HTMLElement>('.city') : null;
  const sheetEl = city && ui.sheet ? app.querySelector<HTMLElement>('.bsheet') : null;
  if (city && sheetEl) city.style.setProperty('--sheet-h', `${sheetEl.offsetHeight}px`);
  app.querySelectorAll<HTMLElement>('[data-keep]').forEach((el) => {
    const m = scrollMemo.get(el.dataset.keep!);
    if (el.dataset.keep === 'city') {
      if (!m || centerCityOn) { centerCity(el, centerCityOn ?? 'p_obelisk', !!m); centerCityOn = null; return; }
    }
    if (m) { el.scrollLeft = m.l; el.scrollTop = m.t; }
  });
  // Pan the tapped structure into view above the sheet, once per selection.
  if (city && sheetEl) { if (sheetFitFor !== ui.selectedPlot) { sheetFitFor = ui.selectedPlot; centerCity(city, ui.selectedPlot, true); } }
  else sheetFitFor = null;
  const strip = app.querySelector<HTMLElement>('.hs-strip');
  if (strip) {
    if (stripX != null) strip.scrollLeft = stripX;
    const sel = strip.querySelector<HTMLElement>('.sel');
    if (sel && (sel.offsetLeft < strip.scrollLeft || sel.offsetLeft + sel.offsetWidth > strip.scrollLeft + strip.clientWidth)) strip.scrollTo({ left: sel.offsetLeft - strip.clientWidth / 2 + sel.offsetWidth / 2, behavior: 'smooth' });
  }
  if (focusKey) {
    const el = app.querySelector<HTMLInputElement>(`[data-input="${focusKey}"]`);
    if (el) { el.focus(); if (caret) el.setSelectionRange(caret[0], caret[1]); }
  }
  const log = app.querySelector('.chat-log'); if (log) log.scrollTop = log.scrollHeight;
  mountSeaMap(state);
}

// Mouse drag pans the city view (touch already pans it natively); a drag never counts as a tap on a building.
let cityPan: { x: number; y: number; l: number; t: number; el: HTMLElement } | null = null;
app.addEventListener('pointerdown', (ev) => {
  cityDragged = false;
  const city = (ev.target as HTMLElement).closest<HTMLElement>('.city');
  if (!city || ev.pointerType !== 'mouse' || ev.button !== 0) return;
  cityPan = { x: ev.clientX, y: ev.clientY, l: city.scrollLeft, t: city.scrollTop, el: city };
});
window.addEventListener('pointermove', (ev) => {
  if (!cityPan) return;
  const dx = ev.clientX - cityPan.x, dy = ev.clientY - cityPan.y;
  if (!cityDragged && Math.hypot(dx, dy) < 6) return;
  cityDragged = true;
  cityPan.el.classList.add('dragging');
  cityPan.el.scrollLeft = cityPan.l - dx; cityPan.el.scrollTop = cityPan.t - dy;
});
window.addEventListener('pointerup', () => { cityPan?.el.classList.remove('dragging'); cityPan = null; });

function refreshLive() {
  document.querySelectorAll<HTMLElement>('[data-res]').forEach((el) => { const v = state.resources[el.dataset.res as keyof GameState['resources']]; el.textContent = el.dataset.compact != null ? fmtCompact(v) : fmtNum(v); });
  document.querySelectorAll<HTMLElement>('[data-stamina]').forEach((el) => { el.textContent = String(Math.floor(state.stamina)); });
  document.querySelectorAll<HTMLElement>('[data-charge]').forEach((el) => { el.textContent = String(Math.floor(state.charge)); });
  document.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => { el.textContent = fmtTime(Math.max(0, Number(el.dataset.until) - state.now) / 1000); });
  document.querySelectorAll<HTMLElement>('[data-bar]').forEach((el) => {
    const [a, b] = el.dataset.bar!.split(',').map(Number);
    el.style.width = `${Math.min(100, Math.max(0, ((state.now - a) / (b - a)) * 100))}%`;
  });
  refreshSeaMap(state);
}

function persist() {
  save(store, state, SAVE_KEY);
  try { store?.set(WALL_KEY, String(Date.now())); } catch { /* ignore */ }
}

async function launch(target: { type: 'monster' | 'tile'; id: string }) {
  const r = await exec('march', target.type, target.id, sanitizeSquad(state, clampSquad(state, ui.march)), ui.marchHero || '');
  result(r, 'March launched');
  if (r.ok) ui.marchHero = '';
}
const battle = (r: CommandResult) => { if (!r.ok) toast(r.reason ?? 'Not possible', true); else { ui.modal = { kind: 'report' }; play(r.won ? 'win' : 'lose'); } };
const purchased = (r: { ok: boolean; reason?: string; name?: string }) => { if (r.ok) play('coin'); toast(r.ok ? `Purchased: ${r.name ?? ''}` : `Purchase failed: ${r.reason === 'insufficient_gems' ? 'not enough Crystals' : (r.reason ?? '').replace(/_/g, ' ')}`, !r.ok); return r.ok; };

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
    case 'tab': ui.tab = v as Tab; ui.queuesOpen = false; ui.sheet = false; ui.mapPanel = null; forgetPaneScroll(); if (v === 'alliance') { void refreshBoard(); void loadAlliances().then(loadChat); } if (v === 'raids') void loadTargets(); break;
    case 'timescale': if (ui.dev) ui.timeScale = Number(v); break;
    case 'skip': if (ui.dev && !sync) { advance(state, state.now + Number(v) * 1000); toast('Advanced the clock by 1 hour'); } break;
    case 'selplot': if (cityDragged) break; ui.selectedPlot = v; ui.sheet = true; ui.queuesOpen = false; break;
    case 'selplotgo': ui.tab = 'base'; if (PLOT_BY_ID[v]) { ui.selectedPlot = v; ui.sheet = true; } centerCityOn = PLOT_BY_ID[v] ? v : null; break;
    case 'closesheet': ui.sheet = false; break;
    case 'queues': ui.queuesOpen = !ui.queuesOpen; break;
    case 'motd': ui.motdOpen = !ui.motdOpen; break;
    case 'mappanel': ui.mapPanel = v === 'hunts' ? 'hunts' : null; if (v) ui.selectedTile = null; break;
    case 'questgo': {
      const st = P.TUTORIAL[state.tutorial.step];
      if (st) { ui.tab = st.tab as Tab; ui.queuesOpen = false; ui.mapPanel = null; forgetPaneScroll(); if (st.target.startsWith('build-')) { ui.selectedPlot = st.target.slice(6); ui.sheet = true; centerCityOn = ui.selectedPlot; } else ui.sheet = false; }
      break;
    }
    case 'build': result(await exec('build', v)); break;
    case 'buildnew': result(await exec('buildnew', v, el.dataset.b)); break;
    case 'preview': ui.modal = { kind: 'preview' }; break;
    case 'settings': ui.modal = { kind: 'settings', canInstall: !!installPrompt }; break;
    case 'install': if (installPrompt) { void installPrompt.prompt(); installPrompt = null; ui.modal = null; } break;
    case 'closemodal': if (ui.modal?.kind === 'intro' && sync) void exec('intro'); ui.modal = null; break;
    case 'closemodal-selob': ui.modal = null; ui.tab = 'base'; ui.selectedPlot = 'p_obelisk'; ui.sheet = true; centerCityOn = 'p_obelisk'; break;
    case 'openoffer': ui.modal = { kind: 'offer', id: v }; break;
    case 'odds': ui.modal = { kind: 'odds' }; break;
    case 'beacon': ui.modal = { kind: 'beacon' }; break;
    case 'research': result(await exec('research', v)); break;
    case 'train': result(await exec('train', v, Math.floor(ui.trainCount[v] ?? 10))); break;
    case 'heal': result(await exec('heal')); break;
    case 'speedup': result(await exec('speedup', v, Math.floor(Number(el.dataset.min)))); break;
    case 'gemfinish': result(await exec('gemfinish', v)); break;
    case 'freefinish': result(await exec('freefinish', v)); break;
    case 'help': result(await exec('help', v), 'Covenant help requested'); break;
    case 'gotostore': ui.modal = null; ui.tab = 'store'; ui.storeCat = v as StoreCategory; break;
    case 'batteryprompt': ui.modal = { kind: 'battery' }; break;
    // Sonar Radar: opening it marks the contacts as seen (the NEW labels show on this first view).
    case 'radar': ui.modal = { kind: 'radar' }; render(); void exec('intelseen'); return;
    case 'intellocate': ui.modal = null; ui.tab = 'map'; ui.selectedTile = `intel:${v}`; locateIntel(state, v); break;
    case 'inteldispatch': { const r = await exec('inteldispatch', v, sanitizeSquad(state, clampSquad(state, ui.march)), ui.marchHero || ''); result(r, 'Dispatched: the sub is on its way'); if (r.ok) ui.marchHero = ''; break; }
    case 'intelclaim': {
      const before = state.intel.level, r = await exec('intelclaim', v);
      result(r, state.intel.level > before ? `📡 Intel reward claimed · Radar Array Lv. ${state.intel.level}! +1 Sonar Beacon` : '📡 Intel reward claimed');
      break;
    }
    case 'intelrefresh': result(await exec('intelrefresh'), '📡 Fresh Sonar Contacts on the scope'); break;
    case 'usebattery': { const r = await exec('usebattery', v || 'pack'); result(r, `🔋 +${v === 'cell' ? E.CELL_CHARGE : E.HEAVY_CHARGE} Searchlight Charge`); break; }
    case 'crystalrefill': result(await exec('crystalrefill'), `⚡ +${E.REFILL_CHARGE} Searchlight Charge`); break;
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
    case 'gearopen': ui.modal = { kind: 'gear', heroId: v, slot: el.dataset.slot as GearSlot }; break;
    case 'gear': { const r = await exec('gear', v, el.dataset.slot, Number(el.dataset.n || 1)); toast(r.ok ? `Enhanced ${r.name ?? ''}`.trim() : r.reason ?? 'Not enough Orichalcum', !r.ok); break; }
    case 'gearstar': { const r = await exec('gearstar', v, el.dataset.slot); toast(r.ok ? '★ Mastery star reforged' : r.reason ?? 'Not enough Essence Stones', !r.ok); break; }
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
    case 'seltile': ui.selectedTile = v || null; if (v) ui.mapPanel = null; break;
    case 'monster': await launch({ type: 'monster', id: v }); break;
    case 'attacktile': await launch({ type: 'tile', id: v }); break;
    case 'seltarget': ui.selectedTarget = v; break;
    case 'scout': result(await exec('scout', v), 'Scout report in'); break;
    case 'raid': { const r = await exec('raid', v, sanitizeSquad(state, clampSquad(state, ui.march)), ui.marchHero || ''); result(r, 'Raid launched'); if (r.ok) ui.marchHero = ''; break; }
    case 'refreshtargets': await loadTargets(); break;
    case 'scoutreal': {
      const r = await net<Res & { intel?: Intel }>('ad_scout', { target: v });
      if (r?.result?.ok && r.intel && ui.net) { ui.net.intel[v] = r.intel; toast('Scout report in'); } else if (r) toast(r.result?.reason ?? 'Scouting failed', true);
      break;
    }
    case 'raidreal': {
      const r = await net<Res>('ad_raid', { target: v, squad: sanitizeSquad(state, clampSquad(state, ui.march)), hero: ui.marchHero || '' });
      if (r?.result?.ok) { toast('Raid launched — they have been warned'); ui.marchHero = ''; play('alarm'); void loadTargets(); } else if (r) toast(r.result?.reason ?? 'Raid failed', true);
      break;
    }
    case 'allicreate': await alliAction('ad_alliance_create', { name: ui.forms.alliName, tag: ui.forms.alliTag }, 'Covenant founded!'); break;
    case 'allijoin': await alliAction('ad_alliance_join', { id: v }, 'Welcome to the covenant!'); break;
    case 'allileave': if (confirm('Leave your covenant?')) await alliAction('ad_alliance_leave', {}, 'You left the covenant'); break;
    case 'chatchan': if (ui.net) { ui.net.chat.channel = v as 'world' | 'alliance' | 'system'; ui.net.chat.messages = []; void loadChat(); } break;
    case 'chatsend': await sendChat(); break;
    case 'chatreport': {
      const m = ui.net?.chat.messages.find((x) => x.id === v);
      if (m && confirm(`Report this message from ${m.name}?`)) { const r = await net('ad_chat_report', { messageId: m.id, senderId: m.senderId, text: m.text, channel: ui.net!.chat.channel }); if (r) toast('Reported — thank you'); }
      break;
    }
    case 'chatblock': if (confirm('Block this player? You will no longer see their messages.')) { await exec('block', v); toast('Player blocked'); void loadChat(); } break;
    case 'rename': { const r = await exec('rename', ui.forms.rename || state.commander); result(r, `You are now ${state.commander}`); if (r.ok) ui.forms.rename = ''; break; }
    case 'relocate': result(await exec('relocate', v || ''), 'Dome relocated'); break;
    case 'marchauto': {
      const cap = A.marchCapacity(state, ui.marchHero || null); const total = TROOP_CLASSES.reduce((a, c) => a + state.troops[c], 0) || 1;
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
  if (kind === 'f-rename') ui.forms.rename = el.value;
  if (kind === 'f-alliname') ui.forms.alliName = el.value;
  if (kind === 'f-allitag') ui.forms.alliTag = el.value.toUpperCase();
  if (kind === 'f-chat') ui.forms.chat = el.value;
  const b = el.parentElement?.querySelector('b'); if (b && (el as HTMLInputElement).type === 'range') b.textContent = el.value;
});
app.addEventListener('change', (ev) => { if ((ev.target as HTMLInputElement).type !== 'text') render(); });
app.addEventListener('keydown', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (ev.key === 'Enter' && el.dataset.input === 'f-chat') { ev.preventDefault(); void sendChat(); }
});

let last = performance.now(), lastSave = 0, lastRender = 0, lastHeardLog = state.now, lastChatPoll = 0, lastTargetsPoll = 0;
function loop(now: number) {
  const dt = Math.min(5000, now - last);
  last = now;
  const prev = state.marches.map((m) => m.id + m.resolved).join() + state.popups.queue.length + state.log.length;
  const events = advance(state, state.now + dt * ui.timeScale);
  sync?.tick(Date.now());
  if (sync?.status === 'online' && ui.tab === 'alliance' && Date.now() - lastChatPoll > 5000) { lastChatPoll = Date.now(); void loadChat(); }
  if (sync?.status === 'online' && ui.tab === 'raids' && Date.now() - lastTargetsPoll > 30000) { lastTargetsPoll = Date.now(); void loadTargets(); }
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
bindSeaMap(app, () => state, () => ui.timeScale, {
  // Scan / SWEEP spend a fixed amount of Charge; no re-render, so the map keeps running smoothly.
  spend: async (kind) => {
    const r = await exec('searchlight', kind);
    if (!r.ok) { toast(`🔋 ${r.reason ?? 'Not enough Charge'}. +1 every 5 min, or tap ＋ to recharge.`, true); return false; }
    return true;
  },
});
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
