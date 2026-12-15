import { DOCTRINE_BY_ID } from './data/covenant';
import { morphHtml, morphRun } from './ui/morph';
import { addFuelCells, stormDebugSet, type StormPhase } from './core/storm';
import { registerPush, setPushPref, type PushCategory } from './platform/push';
import { createPurchaseService } from './monetization/purchaseService';
import { StripeProvider, clearStripeReturn, stripeReturn } from './monetization/stripe';
import { setGfx } from './utils/gfx';
import { reportToken } from './ui/mail';
import * as Wr from './core/wars';
import { powerTick } from './ui/juice';
import { GROUND } from './ui/dome';
import { stormClock } from './ui/stormui';
import { LIVE, listenForMoves } from './net/socket';
import { IS_DEV_BUILD, checkDevKey, enforcerAvailable, freePacksOn, lockOwner, secretTapCounter, secretTriggerEnabled, unlockOwner } from './utils/devEnforcer';
import '@fontsource/oswald/latin-500.css';
import '@fontsource/oswald/latin-600.css';
import '@fontsource/oswald/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import './ui/styles.css';
import { PLOTS, PLOT_BY_ID } from './data/dome';
import { TROOP_CLASSES, squadSize, type TroopClass } from './data/troops';
import { RANDOM_COMMANDS, runCommand, sanitizeSquad, type CommandResult } from './core/commands';
import { GameServer, REQUEST_TIMEOUT_MS, forgetDevice, serverConfig } from './net/server';
import { nativeStore } from './monetization/native-payments';
import { handleBackButton, isNativeApp } from './platform/native';
import { DELETE_WORD } from './ui/modals';
import { OFFLINE_REASON, SyncEngine } from './net/sync';
import * as A from './core/actions';
import { accordOf, ownerTag as pactTag } from './core/accord';
import { pvpTargets } from './core/pvp';
import { tileById } from './core/world';
import { nodeById, occupantAt } from './core/gather';
import * as E from './core/economy';
import { DAILY_MILESTONES, DAILY_QUESTS, LOGIN_REWARDS, SEA_MONSTERS } from './data/content';
import { newSearch, tidyQuery, type SearchTab } from './ui/sonarsearch';
import { PASS_TRACK, passLevel } from './monetization/seasonPass';
import * as X from './core/sublevel';
import { depthText, forgeLevel, milestone, stageDef } from './data/sublevel';
import { newExpUi, type ExpPanel, type SquadTarget } from './ui/sublevel';
import { OPENS, crucibleList, type OpsMode, type TrialBoardView } from './ui/trenchops';
import * as Ar from './core/ops/crucible';
import * as Fr from './core/ops/freighterEscort';
import * as Su from './core/systems/covenantSurge';
import * as Pb from './core/systems/benthicProbes';
import type { RigSlot, SymbiontId } from './core/systems/state';
import { newRigUi } from './ui/rig';
import * as Dr from './core/systems/trenchDirective';
import { newDirectiveUi, type DirectiveBoard, type DirectiveUi } from './ui/directive';
import * as Vt from './core/systems/pressureVault';
import { newVaultUi, type VaultUi, type VaultVisit } from './ui/vault';
import { allyRequests, assistsLeft, covMembers, inCovenant } from './core/covenant';
import * as C from './core/covenant';
import * as O from './core/covorder';
import type { BadgeId } from './core/covorder';
import { charterOf } from './ui/charter';
import { cancelCrop, finishCrop, loadAvatarFile, mountCrop, setZoom } from './ui/avatarpick';
import { isPortraitKey as O_isPortrait } from './core/avatar';
import { CHANNELS, chatDrawer, feed, markSeen, miniChat, miniChatShown, newChatUi, privatePeer } from './ui/chat';
import { covGifts, giftsReady } from './core/covgifts';
import { slotAt } from './core/calendar';
import { scanPct as sysScanPct } from './core/systems/bonuses';
import type { SurgeView } from './ui/surgeui';
import { laneList, newFreighterUi, probeFreighterArt, type FreighterTab } from './ui/freighter';
import * as Dv from './core/ops/rogueliteDive';
import * as So from './core/ops/sonarSalvage';
import * as Tr from './core/ops/leviathanTrial';
import { fmtCompact, fmtNum, fmtTime } from './core/format';
import { RESOURCES, type ResourceId } from './data/resources';
import { canRecruit, freeScansReady, isRecruited, promoteCost, type ScanResult } from './core/heroes';
import { BUILDINGS } from './data/buildings';
import * as P from './core/progress';
import * as I from './core/intel';
import * as Lv from './core/liveops';
import * as Cr from './core/cmdrank';
import * as G from './core/veil';
import { mergeGrants } from './core/grants';
import { musicDebug, preloadMusic, setMusic, unlockAudio } from './platform/audio';
import { playClaim, playSonarPing, playTap, setSfx } from './platform/sfx';
import { REVEAL_SWEEP_MS, bigPull, revealLength } from './ui/relay';
import { setHaptics, vibrate, HAPTIC } from './platform/haptics';
import { SonarAlertOverlay } from './ui/sonar';
import * as Sn from './core/sonar';
import * as Dd from './core/drydock';
import * as Cu from './core/catchup';
import { enableNotifications, schedule as scheduleNotifications, toggleReminder } from './platform/notify';
import { setLang, type Lang } from './platform/i18n';
import { loadLiveOps, pendingMail } from './platform/liveops';
import { browserStore, deserialize, load, loadFailed, save, serialize } from './core/save';
import { dayIndex, newGame, type GameState } from './core/state';
import { advance } from './core/tick';
import { FREE_DAILY_SKU, SKU_BY_ID, type Grant } from './monetization/catalog';
import { prestigeLevel } from './monetization/prestige';
import type { Tap } from './core/expsim';
import { StoreService, purchasesRemaining } from './monetization/store';
import type { Board } from './core/social';
import { installSpriteFallback, resIcon, resolveSprite, tintWarmEmoji, uiSprite } from './ui/html';

// Currency icons painted by the art team, shared with the stylesheet as custom properties (so the Vite base path applies).
installSpriteFallback();
for (const k of ['crystal', 'pearl', 'hydro', 'biotag', 'beacon_standard', 'beacon_deep']) {
  const url = uiSprite(`cur_${k}`);
  document.documentElement.style.setProperty(`--cur-${k}`, `url("${url}")`);
  void resolveSprite(url).then((ok) => { if (ok !== url) document.documentElement.style.setProperty(`--cur-${k}`, ok ? `url("${ok}")` : 'none'); });
}
import { HERO_BY_ID, type GearSlot } from './data/heroes';
import { kcAuto, kcFold, kcReplay, kcSelect, kcStep, mountKillCam } from './ui/killcam';
import { inGrid } from './ui/coords';
import { sea } from './ui/mapgate';
import { citadelTile } from './core/citadel';
import { GRID, tilePos, toCoord } from './core/mapgeo';
import { homeTile } from './core/world';
import { battleOpen, closeBattle, watchable } from './ui/battlestate';
import { installVeilArt } from './ui/veilfx';
import { hullPct } from './core/breach';
import { refreshBreach } from './ui/breach';
import { type CombatReport } from './core/reports';
import { drydockOverlay, medbayOverlay, repairCount } from './ui/fleet';
import { resupplyAnim } from './ui/catchup';
import { salvageReady } from './ui/engage';
import { chapterAnim } from './ui/screens';
import { probeArt, setFleetSkin } from './ui/art';
import { LOOK_BY_ID, lookOf } from './core/fleetlook';
import { equalSquad, fleetHeroes } from './ui/command';
import type { CovTab } from './ui/expcov';
import type { DoctrineId } from './data/covenant';
import { engineeringOverlay } from './ui/engineering';
import { startCoreFx } from './ui/corefx';
import { setSwimActive } from './ui/domeswim';
import { focusPainted, mountPainted, paintedDragged } from './ui/painted';
import { dominionOpts, idlePlots } from './ui/baseview';
import { RESEARCH_BY_ID, type BranchId } from './data/research';
import {
  DOCK_TABS, alertBar, alertRail, bottomDock, hudTop, queuesDrawer, questPill, baseView, clampSquad, lazyHtml, loadLazy, mapView, modalHtml, onLazyReady,
  type ChatChan, type ChatMsg, type Intel, type NetUi, type RealTarget, type Tab, type UiState,
} from './ui/views';
import { grantText, shopRoute } from './ui/common';
import type { ExTab, ShopTab } from './ui/types';
import { stockShelf } from './core/dailystock';
import { packItem, type PackTab } from './core/backpack';
import { QM_ITEMS } from './data/territory';
import { startSkinFx } from './ui/skinfx';
import * as Lp from './core/loops';
import { loops } from './core/loopstate';
import { burstDone, noteCompletions, playSpin, takeDone, toggleRailFold } from './ui/loopsui';
import { barTarget, flyBurst, plus } from './ui/flyfx';
import { helpBoard, realHelp, setCovReports, setHelpBoard, setRallyBoard, type CovReportView } from './net/helpboard';
import type { RallyView } from './core/covrally';
import type { HelpView } from './core/covhelp';
import { openMinigame, openReactorFix, openWrathSortie, type BoardRow, type MgGame } from './ui/minigames';
import { reactorGridLevel } from './core/crew';
import { playBuilding, playUi, setAmbience, setAmbienceScene, setAmbienceVolume, setEffectsVolume } from './platform/sfx';
import { setMusicVolume } from './platform/audio';
import { setA11y, type TextSize } from './platform/a11y';
import { openHadal, setHadalStatus, type HadalStatus } from './ui/hadal';
import { translateTree, watchOverlays } from './platform/translate';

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

/** The screen named in ?tab=, if it is one the game has; anything else opens the Dominion. */
function startTab(raw: string | null): Tab {
  const t = raw === 'pact' ? 'covenant' : raw;
  return (['base', 'quests', 'events', 'sublevel', 'heroes', 'barracks', 'research', 'map', 'raids', 'covenant', 'store'] as Tab[]).find((x) => x === t) ?? 'base';
}
const ui: UiState = {
  tab: startTab(params.get('tab')), selectedPlot: 'p_magmacore', selectedTile: null, selectedHero: 'rory',
  march: { ironclad: 20, rifleman: 15, sapper: 10, rally: 0 }, marchHero: '', marchHeroes: [], selectedTarget: null, trainCount: { ironclad: 20, rifleman: 20, sapper: 20, rally: 1 }, board: 'power',
  covTab: 'home', covDoctrine: 'torpedo', rallyJoin: null,
  modal: null, timeScale: DEV_TOOLS && !netCfg ? Number(params.get('speed') ?? 1) || 1 : 1, dev: DEV_TOOLS && !netCfg && params.has('dev'),
  net: netCfg ? { status: 'connecting', boards: {}, targets: null, intel: {}, covenants: null } : null,
  chat: newChatUi(),
  forms: { rename: '', covName: '', covTag: '', chat: '', pinLabel: '', domeName: '', devKey: '', recover: '', delConfirm: '' },
  relocating: false, terrPlace: null,
};

if (!state.introSeen && !netCfg) { ui.modal = { kind: 'intro' }; state.introSeen = true; }

/** Open Trench Engineering over the Dominion, on the branch of the running project (or the one last viewed). */
function openEngineering(branch?: BranchId) {
  const running = state.queues.research ? RESEARCH_BY_ID[state.queues.research.target]?.branch : undefined;
  ui.tab = 'base'; ui.sheet = false; ui.queuesOpen = false;
  ui.eng = { branch: branch ?? ui.eng?.branch ?? running ?? 'dome', node: null };
}
/** Open the Submarine Drydock or Trench Medbay overlay over the Dominion. */
function openFleet(view: 'drydock' | 'medbay') {
  ui.tab = 'base'; ui.sheet = false; ui.queuesOpen = false; ui.eng = null; ui.modal = null;
  ui.fleet = { view, cls: ui.fleet?.cls ?? 'ironclad' };
}
if (ui.tab === 'research') openEngineering();
if ((ui.tab as string) === 'barracks') openFleet('drydock');
const app = document.getElementById('app')!;
// The Perimeter Sonar overlay sits beside #app, so full re-renders never wipe it (ui/sonar.ts).
const sonarHost = document.createElement('div');
app.after(sonarHost);
const sonar = new SonarAlertOverlay(sonarHost);
const updateSonar = () => sonar.update(state, { modalOpen: !!(ui.modal || ui.fleet || ui.eng), tab: ui.tab });
let toastTimer = 0;
function toast(msg: string, err = false, plain = false) {
  // The same message again while it still shows (a double tap, a server echo): keep the one on screen a little longer.
  const same = document.querySelector<HTMLElement>('.toast');
  if (same && same.dataset.msg === msg && !plain) { clearTimeout(toastTimer); toastTimer = window.setTimeout(() => same.remove(), 2600); return; }
  same?.remove();
  const el = document.createElement('div');
  el.className = `toast ${err ? 'err' : ''}`;
  el.textContent = msg; el.dataset.msg = msg;
  tintWarmEmoji(el);
  // While the Sonar Alert bar shows, the toast takes its own row under the bar (and above the Defense Response
  // drawer) inside the bar's stack, so it can never cover the countdown or the drawer header.
  if (document.documentElement.classList.contains('sonar-bar-on')) { el.classList.add('in-sonar'); sonar.toastSlot.appendChild(el); }
  else { el.classList.add('placing'); document.body.appendChild(el); requestAnimationFrame(() => placeToast(el)); }
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2600);
  // Offline refusals come with something to press.
  if (!plain && msg === OFFLINE_REASON && sync) offlineNotice();
}
/** What a toast must never cover: titles and section headings, modal and overlay headers, and anything you press. */
const TOAST_KEEP_CLEAR = 'h1, h2, h3, h4, .fl-head, .modal-x, .sd-head, button, .btn, [data-act]:not(.modal-back):not(.modal), input, .al-chip';
/**
 * Put a toast where it covers nothing that matters, after the render its action caused (so a modal that just closed is
 * gone): just under the resource bar, else just above the dock (and the Quest Tracker bar), else whichever of the two
 * covers less. Anything taller than 140 px (a whole card) is not counted.
 */
function placeToast(el: HTMLElement) {
  if (!el.isConnected) return;
  const vh = window.innerHeight;
  const hud = document.querySelector('#app .hud-top')?.getBoundingClientRect();
  const top = Math.round((hud?.bottom ?? 48) + 6);
  const lows = [...document.querySelectorAll<HTMLElement>('#app .dock, #app .quest-pill.bar, #app .mchat')].map((e) => e.getBoundingClientRect()).filter((r) => r.height && r.top > vh / 2);
  const bottom = Math.round(vh - Math.min(vh - 8, ...lows.map((r) => r.top)) + 8);
  const keep = [...document.querySelectorAll<HTMLElement>(TOAST_KEEP_CLEAR)].filter((e) => !el.contains(e)).map((e) => e.getBoundingClientRect())
    .filter((r) => r.width && r.height && r.height < 140 && r.bottom > 0 && r.top < vh);
  const cover = () => { const r = el.getBoundingClientRect(); return keep.reduce((n, k) => n + (k.left < r.right && k.right > r.left && k.top < r.bottom && k.bottom > r.top ? 1 : 0), 0); };
  const atY = (y: number) => { el.style.top = `${y}px`; el.style.bottom = 'auto'; return cover(); };
  const atBottom = () => { el.style.top = 'auto'; el.style.bottom = `${bottom}px`; return cover(); };
  // Under the resource bar if that covers nothing; otherwise above the dock (or the bar, whichever covers less). Never
  // mid-screen, where it would sit on the very rows being read. A toast lets taps through (pointer-events: none).
  const upper = atY(top);
  if (upper) { const lower = atBottom(); if (lower > upper) atY(top); }
  el.classList.remove('placing');
}
/**
 * "Reconnecting to Trench…": a slim, non-blocking strip under the HUD while the signal is gone (the game keeps
 * running on its own clock and queues your commands). When the link returns it hides and the game resyncs at once,
 * so timers and marches snap back to the server's copy.
 */
let linkDownAt = 0, relinkTimer = 0;
function relink(down: boolean) {
  let el = document.querySelector<HTMLElement>('.relink');
  if (down) {
    if (linkDownAt) return;
    linkDownAt = Date.now();
    clearTimeout(relinkTimer);
    relinkTimer = window.setTimeout(() => {
      if (!linkDownAt) return;
      if (!el) { el = document.createElement('div'); el.className = 'relink'; el.setAttribute('role', 'status'); el.innerHTML = '<i aria-hidden="true"></i><span>Reconnecting to Trench…</span>'; document.body.appendChild(el); }
      el.classList.add('on');
    }, 2500); // a blip shorter than this never shows
    return;
  }
  if (!linkDownAt) return;
  linkDownAt = 0; clearTimeout(relinkTimer);
  el?.classList.remove('on');
  if (sync) { void sync.retryNow(); sync.poke(); }
}
function setLink(open: boolean) { relink(!open); }
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => { if (sync) relink(true); });
  window.addEventListener('online', () => { if (sync) relink(false); });
}
function offlineNotice() {
  notice(OFFLINE_REASON, 'Retry now', () => {
    toast('Reconnecting…');
    void sync!.retryNow().then((ok) => { if (ok) toast('Back online: try that again'); else offlineNotice(); });
  });
}
/** A toast with one button (e.g. "Watch" for a battle that just ended elsewhere); it stays a little longer. */
function notice(msg: string, label: string, run: () => void) {
  toast(msg, false, true);
  const el = document.querySelector<HTMLElement>('.toast'); if (!el) return;
  el.classList.add('act');
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  b.addEventListener('click', () => { el.remove(); run(); });
  el.appendChild(b);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 7000);
}
/** Each timer id seen on screen → its queue slot (actions.ts queueKey), so a tap on a stale button finds the live timer. */
const queueSlots = new Map<string, string>();
const allQueues = (s: GameState) => [...s.queues.build, s.queues.research, s.queues.train, s.queues.repair].filter((q): q is NonNullable<typeof q> => !!q);
const queueIds = (s: GameState) => allQueues(s).map((q) => q.id).join(',');
function noteQueues(s: GameState) {
  for (const q of allQueues(s)) queueSlots.set(q.id, A.queueKey(q));
  if (queueSlots.size > 120) for (const k of [...queueSlots.keys()].slice(0, 60)) queueSlots.delete(k);
}
/** The live timer a queue button means: by its id, or by the slot that id was in. */
const liveQueue = (id: string) => A.findQueue(state, id) ?? (queueSlots.has(id) ? A.findQueueByKey(state, queueSlots.get(id)!) : null);
const QUEUE_ACTS = new Set(['freefinish', 'crystalfinish', 'accelerator', 'help']);
const result = (r: { ok: boolean; reason?: string }, okMsg?: string) => { if (!r.ok) toast(r.reason ?? 'Not possible', true); else if (okMsg) toast(okMsg); };

if (loadFailed && !netCfg) toast('Your saved game could not be read, so a new one was started. A backup copy of the old save was kept on this device.', true);

const gameServer = netCfg ? new GameServer(netCfg) : null;
const sync = gameServer ? new SyncEngine(gameServer, {
  getState: () => state,
  // The server's copy replaces ours. When it re-issued a timer's id, redraw so no button still carries the old one.
  setState: (s) => { const before = queueIds(state); noteQueues(state); state = s; if (queueIds(s) !== before) queueMicrotask(render); },
  onStatus: (st, detail) => { void detail; if (ui.net) { const was = ui.net.status; ui.net.status = st; if (st === 'offline' && was !== 'offline') relink(true); else if (st === 'online' && was === 'offline') relink(false); render(); } },
  onRejected: (_c, reason) => toast(`Server: ${reason}`, true),
}) : null;

/**
 * The Trench Map is a separate chunk (ui/mapgate.ts). `loadSea` fetches and binds it once; `withSea` runs a map
 * call now if it is loaded, else as soon as it arrives.
 */
type Sea = typeof import('./ui/seamap');
let seaLoading: Promise<Sea> | null = null;
function loadSea(): Promise<Sea> {
  return seaLoading ??= import('./ui/seamap').then((M) => {
    M.bindSeaMap(app, () => state, () => ui.timeScale, {
      // Scan / SWEEP spend a fixed amount of Charge; no re-render, so the map keeps running smoothly.
      spend: async (kind) => {
        const r = await exec('searchlight', kind);
        if (!r.ok) { toast(`${r.reason ?? 'Not enough Oxygen'}. +1 O₂ every 5 min, or tap ＋ on the O₂ pill to refill.`, true); return false; }
        return true;
      },
    });
    sea.mod = M;
    if (ui.tab === 'map') render();
    return M;
  }).catch((e) => { seaLoading = null; if (ui.tab === 'map') toast('The Trench Map could not load. Check your connection.', true); throw e; });
}
function withSea(f: (M: Sea) => void) {
  if (sea.mod) { f(sea.mod); return; }
  void loadSea().then((M) => { f(M); render(); }).catch(() => undefined);
}
/** The dome has landed: leave preview mode, centre the map on it and light the water in radar range. */
function arrived() {
  ui.relocating = false; ui.selectedTile = null;
  const h = tilePos(homeTile(state.world)), c = toCoord(h.x, h.y);
  withSea((M) => { M.locateCoord(c.X, c.Y, false); if (ui.tab === 'map') { render(); M.revealArrival(state); } });
}
const crestTaps = secretTapCounter();
function openEnforcer() {
  if (ui.net && gameServer) ui.net.userId = gameServer.userId;
  ui.modal = { kind: 'enforcer' };
}

/** Run a game command: locally in offline mode; optimistically or authoritatively through the server otherwise. */
async function exec(t: string, ...a: unknown[]): Promise<CommandResult> {
  const cmd = { t, a };
  if (!sync) return runCommand(state, cmd);
  return RANDOM_COMMANDS.has(t) ? sync.authoritative(cmd) : sync.submit(cmd);
}

/** Store purchases. Free/crystal SKUs are commands; real-money ones charge the platform, then the server verifies the receipt. */
/** Free Shop Packs (owner tools): claim through the game server's owner check, then the usual celebration. */
async function claimFreePack(ref: string) {
  const r = await exec('enforcerclaim', ref);
  if (!r.ok) { result(r); return; }
  if (ui.modal?.kind === 'confirmbuy' || ui.modal?.kind === 'offer') ui.modal = null;
  toast(`${r.name ?? 'Pack claimed free'} · $0, no payment`);
}
let nativeProvider: { restore(): Promise<boolean> } | null = null;
const purchaseService = createPurchaseService({ getState: () => state, exec, sync: sync ?? null, shop, freePacks: () => freePacksOn(state), native: () => nativeProvider });
async function buy(ref: string): Promise<{ ok: boolean; reason?: string; name?: string }> { return purchaseService.buy(ref); }

/**
 * The apps sell through the App Store / Google Play. A payment the store approved while nobody was waiting for it
 * (the app closed mid-purchase, or a bank approval that came later) is delivered here, one at a time.
 */
let orphanChain: Promise<unknown> = Promise.resolve();
function startNativeStore() {
  void nativeStore(render).then((p) => {
    if (!p) return;
    shop.useProvider(p); nativeProvider = p;
    p.onOrphan((u) => {
      orphanChain = orphanChain.then(async () => {
        if (!sync) return;
        const res = await sync.purchase(u.ref, p.id, u.receipt);
        await p.settle(u.handle, res);
        if (res.ok) { toast(`Purchase delivered: ${res.name ?? ''}`); render(); }
      }).catch(() => undefined);
    });
    return p.init();
  }).catch((e) => console.warn('[store] could not start', e));
}

/** Server-mode helpers: every call reports failures as a toast instead of throwing. */
async function net<T>(id: string, payload: unknown = {}): Promise<T | null> {
  if (!sync) return null;
  try { return await sync.call<T>(id, payload); } catch (e) { toast(e instanceof Error ? e.message : 'Server error', true); return null; }
}
type Res = { result?: { ok: boolean; reason?: string } };
type CovRes = Res & { mine: NonNullable<NetUi['covenants']>['mine']; open: NonNullable<NetUi['covenants']>['open'] };
/** The real Covenant's help board (open requests, assists left). */
/** The Hadal War: this Covenant's registration, live war and past results (server/src/hadal.ts). */
async function loadHadal() {
  if (!gameServer) return;
  const r = await net<HadalStatus>('ad_hadal_status');
  if (r) { setHadalStatus(r); render(); }
}
async function loadHelp() {
  if (!gameServer || !realHelp(state)) return;
  const r = await net<{ requests: HelpView[]; assistsLeft: number }>('ad_help_list');
  if (r) { setHelpBoard(r); render(); }
}
let helpPolledAt = 0;
/** The real Covenant's rally board (mustering rallies, recent outcomes). */
async function loadRallies() {
  if (!gameServer || !realHelp(state)) return;
  const r = await net<{ open: RallyView[]; recent: RallyView[] }>('ad_rally_list');
  if (r) { setRallyBoard(r); render(); }
}
let ralliesPolledAt = 0;
async function loadCovReports() {
  if (!gameServer || !realHelp(state)) return;
  const r = await net<{ reports: CovReportView[] }>('ad_cov_reports');
  if (r) { setCovReports(r); render(); }
}
async function loadTargets() { const r = await net<{ targets: RealTarget[] }>('ad_targets'); if (r && ui.net) { ui.net.targets = r.targets; render(); } }
/** When the newest line of a chat channel was posted (0 for an empty one). */
const latestAt = (ch: ChatChan) => feed(state, ui, ch).at(-1)?.at ?? 0;
async function loadCovenants() { const r = await net<CovRes>('ad_pacts'); if (r && ui.net) { ui.net.covenants = { mine: r.mine, open: r.open }; if (!r.mine && ui.chat.channel === 'pact') ui.chat.channel = 'world'; render(); } }
const pactChatOpen = () => !!ui.net?.covenants?.mine || !!state.pact?.id;
/** The channel the full chat shows, fresh from the server. */
async function loadChat() {
  const ch = ui.chat.channel;
  if (!ui.net || ch === 'system' || (ch === 'pact' && !pactChatOpen())) return;
  const r = await net<{ messages: ChatMsg[] }>('ad_chat_list', { channel: ch });
  if (r) { ui.chat.feeds[ch] = r.messages; render(); }
}
/** The mini-chat bar: the latest lines of all three channels in one quiet call (a failed poll just waits for the next). */
async function peekChat() {
  if (!sync || sync.status !== 'online') return;
  try {
    const r = await sync.call<Record<ChatChan, ChatMsg[]>>('ad_chat_peek', {});
    for (const ch of CHANNELS) if (Array.isArray(r[ch])) ui.chat.feeds[ch] = r[ch];
    renderOwed = true;
  } catch { /* next poll */ }
}
async function covAction(id: string, payload: unknown, okMsg: string) {
  const r = await net<CovRes>(id, payload);
  if (!r || !ui.net) return;
  ui.net.covenants = { mine: r.mine, open: r.open };
  if (r.result?.ok) { toast(okMsg); ui.forms.covName = ''; ui.forms.covTag = ''; } else toast(r.result?.reason ?? 'Not possible', true);
  if (!r.mine && ui.chat.channel === 'pact') ui.chat.channel = 'world';
  void loadChat();
}
async function sendChat() {
  const ch = ui.chat.channel, text = ui.forms.chat.trim();
  if (ch === 'system' || !text) return;
  const to = ch === 'private' ? privatePeer(state, ui) : null;
  if (ch === 'private' && !to) { toast('Pick a commander to message', true); return; }
  if (!ui.net) {
    // Offline the simulated channels have no server: keep what you typed for this session.
    ui.chat.sent[ch] = [...ui.chat.sent[ch], { id: `me${Date.now()}`, senderId: 'you', name: state.commander, tag: C.membership(state)?.tag ?? '', text: text.slice(0, 200), at: state.now, you: true, peer: to ?? undefined }].slice(-30);
    ui.forms.chat = ''; render(); return;
  }
  const r = await net<{ messages: ChatMsg[] }>('ad_chat_send', { channel: ch, text, to: to?.id });
  if (r) { ui.chat.feeds[ch] = r.messages; ui.forms.chat = ''; }
  render();
}
/** A Warlord's charter change: the server's ad_pact_order online, the matching command offline. */
async function charterOp(op: string, args: Record<string, unknown>, cmd: [string, ...unknown[]], okMsg: string) {
  if (ui.net) { await covAction('ad_pact_order', { op, ...args }, okMsg); return; }
  result(await exec(...cmd), okMsg);
}
function charterDraft(): NonNullable<UiState['covDraft']> {
  if (!ui.covDraft) { const c = charterOf(state, ui); ui.covDraft = { titles: (c?.order.titles ?? O.DEFAULT_TITLES).map((t) => [t[0], t[1]] as [string, string]), name: c?.name ?? '', tag: c?.tag ?? '' }; }
  return ui.covDraft;
}

async function refreshBoard() {
  if (!sync || !ui.net || (ui.board !== 'power' && ui.board !== 'magmacore')) return;
  try { const b = await sync.leaderboard(ui.board); ui.net.boards[ui.board] = { rows: b.rows, you: b.you }; render(); } catch { /* keep simulated board */ }
}

/** One concrete, free next step after a lost stage: fill the squad first, then power, then counters. */
function lossTip(g: number): string {
  const inSquad = X.squadUnits(state).length, owned = Object.values(state.heroes).filter((h) => isRecruited(h)).length;
  if (inSquad < 3 && owned > inSquad) return `Only ${inSquad} hero${inSquad === 1 ? '' : 'es'} went in. Tap Squad and add another: squads of three or more fight far better.`;
  if (state.combatManuals >= 1 && X.squadPower(state) < X.recommended(state, g)) return `You have ${fmtNum(state.combatManuals)} Combat Manual${state.combatManuals === 1 ? '' : 's'}: level up your heroes on the Heroes tab (tap a hero, then MAX).`;
  if (inSquad < 3) return `${inSquad === 1 ? 'One hero' : 'Two heroes'} against a full pack is hard. Collect BioTags for a third hero (Heroes tab, Find BioTags), then put them in your squad.`;
  if (X.squadPower(state) < X.recommended(state, g)) return `Your squad is below the recommended ${fmtNum(X.recommended(state, g))}. Level up your heroes on the Heroes tab.`;
  return 'Bring heroes of the class the stage card says counters the leaders, or level up your heroes.';
}

/**
 * Open the reward pop-up (ui/sublevel.ts rewardModal): the claim has already landed, so the card only shows what
 * came in. Several claims made in one go arrive folded into a single card.
 */
function celebrate(o: { title: string; grants: Grant[]; tag?: string; chest?: string; pts?: number; note?: string }) {
  if (o.grants.length) playClaim();
  ui.modal = { kind: 'xreward', title: o.title, grants: mergeGrants(o.grants), tag: o.tag, chest: o.chest, pts: o.pts, note: o.note };
}
/** HUD counters to pulse on the next draw: the currencies the dismissed reward card paid into. */
let hudPulse: string[] = [];
function pulseFor(grants: Grant[]) {
  const sel = new Set<string>();
  for (const g of grants) {
    if (g.type === 'crystals') sel.add('.cry-hr');
    else if (g.type === 'stamina' || g.type === 'batteryCells' || g.type === 'batteryPacks') sel.add('.charge-hr');
    else if (g.type === 'resources') for (const r of Object.keys(g.bag)) if ((g.bag as Record<string, number>)[r]) sel.add(`.hr.r-${r}`);
  }
  hudPulse = [...sel];
}
/** What a Supply Card pays on a daily claim (core/actions.ts claimCard), read off a scratch copy so it never drifts. */
function cardDaily(before: GameState, t: 'basic' | 'elite'): Grant[] {
  const probe = structuredClone(before), c0 = probe.crystals, ch0 = probe.charge, a0 = probe.acceleratorMinutes, al0 = probe.resources.orichalcum;
  if (!A.claimCard(probe, t).ok) return [];
  const out: Grant[] = [{ type: 'crystals', amount: probe.crystals - c0 }];
  if (probe.charge > ch0) out.push({ type: 'stamina', amount: Math.round(probe.charge - ch0) });
  if (probe.acceleratorMinutes > a0) out.push({ type: 'acceleratorMinutes', amount: probe.acceleratorMinutes - a0 });
  if (probe.resources.orichalcum > al0) out.push({ type: 'resources', bag: { orichalcum: Math.round(probe.resources.orichalcum - al0) } });
  return out;
}
const lidMs = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 120 : 300);

/** The live event the Events tab was last opened on: a newly rotated event shows one badge until it is opened. */
const EVENT_SEEN_KEY = 'ad.events.seen';
let eventSeen = (() => { try { return localStorage.getItem(EVENT_SEEN_KEY) ?? ''; } catch { return ''; } })();
const liveEventKey = () => { const sl = slotAt(state.now); return sl ? `${sl.kind}:${sl.startAt}` : ''; };
function noteEventSeen() {
  const k = liveEventKey();
  if (ui.tab !== 'events' || !k || k === eventSeen) return;
  eventSeen = k;
  try { localStorage.setItem(EVENT_SEEN_KEY, k); } catch { /* private mode: kept for this visit */ }
}

/** Dock badges: only finished rewards waiting to be claimed (core/progress.ts badges). */
function badgeCounts() {
  const heroActions = Object.entries(state.heroes).filter(([id, h]) => (isRecruited(h) ? promoteCost(h!) != null && h!.signatures >= promoteCost(h!)! : canRecruit(state, id))).length + freeScansReady(state); // a free Relay Signal lights the Heroes tab too
  const freeDaily = prestigeLevel(state.prestigePoints) >= 1 && !state.purchases.some((p) => p.sku === FREE_DAILY_SKU && dayIndex(p.at) === dayIndex(state.now)) ? 1 : 0;
  const gift = SKU_BY_ID.daily_free_gift, freeGift = gift && purchasesRemaining(state, gift) > 0 ? 1 : 0;
  const shopClaims = (A.canClaimCard(state, 'basic') ? 1 : 0) + (A.canClaimCard(state, 'elite') ? 1 : 0) + freeDaily + freeGift;
  const inCov = inCovenant(state);
  const covenantHelp = inCov && assistsLeft(state) > 0 ? Math.min(assistsLeft(state), allyRequests(state, A.totalPower(state)).filter((r) => !r.helpedByYou && r.helps < r.maxHelps).length) : 0;
  const crucibleOpen = (P.currentChapter(state)?.n ?? 99) >= OPENS.crucible;
  const covenantClaims = giftsReady(state) + Lp.packGifts(state).length + (crucibleOpen && Ar.payoutReady(state) ? 1 : 0);
  const k = liveEventKey();
  const b = P.badges(state, {
    heroActions, shopClaims, covenantHelp, covenantClaims,
    depthsMilestones: X.unclaimedMilestones(state),
    // Open Sonar Intel missions (new or back and ready) point to the Trench Map.
    contactsReady: I.intelAvailable(state) + I.intelChestsReady(state),
    // The Dome: the AFK Salvage Chest, and idle research / training / repairs / builders.
    baseExtras: (salvageReady(state) ? 1 : 0) + idlePlots(state).size + (state.queues.build.length < A.builderSlots(state) ? 1 : 0),
    questExtras: Cu.milestonesReady(state) + pendingMail(state).length + (state.resupply ? 1 : 0),
    eventExtras: Su.claimableCount(state),
    eventNew: !!k && k !== eventSeen && ui.tab !== 'events',
  });
  // During the tutorial the highlighted next step is the only prompt: no red dots competing with it.
  if (!state.tutorial.done) for (const key of Object.keys(b) as (keyof typeof b)[]) b[key] = 0;
  // A new commander (chapter 1, first 45 minutes) sees dots only where the chapter sends them.
  else if (P.newCommander(state)) { b.covenant = 0; b.events = 0; b.store = 0; }
  return b;
}

/**
 * Thermal Breach: a forced teleport leaves a system notice in the save. Show it as soon as nothing else is up
 * (it replaces the Thermal Breach Status screen, whose breach is over), and keep it until it is acknowledged.
 */
function popBreachNotice() {
  if (!state.breach.notice) { if (ui.modal?.kind === 'breachnotice') ui.modal = null; return; }
  if (!ui.modal || ui.modal.kind === 'breach') { ui.modal = { kind: 'breachnotice' }; }
}

/** When the offer pop-up last opened by itself: its Buy button ignores taps for a moment, so a tap meant for the button underneath cannot buy. */
let offerPoppedAt = 0;
/** Offers already popped this session: one never pops twice, whatever a sync hands back. */
const shownOffers = new Set<string>();
const OFFER_TAP_GUARD_MS = 800;
/** The storm defense as last rendered: when an officer locks in a new start, say so once. */
let stormSeen: { id: string; auto: boolean; startAt: number } | null = null;
/** Building levels as last rendered: a finished upgrade gets its own toast instead of passing silently. */
let plotLevels: Record<string, number> | null = null;
function noteBuilds() {
  const now: Record<string, number> = {};
  for (const [id, p] of Object.entries(state.plots)) now[id] = p.level;
  const was = plotLevels; plotLevels = now;
  if (!was) return;
  const up = Object.keys(now).filter((id) => now[id] > (was[id] ?? 0));
  if (!up.length || up.length > 3) return; // a catch-up after a long absence goes to the log, not a toast storm
  for (const id of up) {
    const b = state.plots[id].building ?? PLOTS.find((x) => x.id === id)?.fixed;
    const name = b ? BUILDINGS[b as keyof typeof BUILDINGS]?.name ?? 'Building' : 'Building';
    toast(`⬆ ${name} upgraded to Lv ${now[id]}`);
  }
}
/** The Relay reveal: a ping as the sweep starts, a bigger cue for an Apex or a direct recruit, and a re-render when it ends. */
let revealTimer = 0;
/** The hero OPEN THE ROSTER points at: their card glows until `until` and is scrolled into view once. */
let heroFlash: { sel: string; tab: Tab; until: number; scrolled: boolean } | null = null;
function startReveal(key: 'silver' | 'gold', results: ScanResult[]) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  ui.modal = { kind: 'recruit', key, results, at: reduced ? 0 : performance.now() };
  if (reduced) return;
  playSonarPing();
  const big = bigPull(results);
  clearTimeout(revealTimer);
  if (big) setTimeout(() => { if (ui.modal?.kind === 'recruit' && ui.modal.at) { playSonarPing(true); vibrate(HAPTIC.sonar); } }, REVEAL_SWEEP_MS + 300);
  revealTimer = window.setTimeout(() => { if (ui.modal?.kind === 'recruit' && ui.modal.at) { ui.modal.at = 0; render(); } }, revealLength(results));
}
function noteStormSchedule() {
  const ev = Su.surge(state).event;
  if (!ev) { stormSeen = null; return; }
  const was = stormSeen;
  stormSeen = { id: ev.id, auto: !!ev.auto, startAt: ev.startAt };
  if (was && was.id === ev.id && was.auto && !ev.auto && ev.by && ev.by !== state.commander) {
    const d = new Date(ev.startAt);
    toast(`${ev.by} scheduled the storm defense: ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`);
  }
}
function popQueuedOffer() {
  // No sales pop-ups over the tutorial: queued offers wait (they stay on the alert rail's Offer chip).
  if (ui.modal || !state.tutorial.done) return;
  while (state.popups.queue.length) {
    const id = state.popups.queue[0];
    // Recorded as a command, so the server's save forgets it too; the session set covers the moment before it syncs.
    void exec('offerseen', id);
    if (state.popups.queue[0] === id) state.popups.queue.shift();
    if (shownOffers.has(id)) continue;
    const o = state.offers.find((x) => x.id === id && !x.purchased && x.expiresAt > state.now);
    // At most one sales pop-up a session: any later offer waits on the rail's countdown chip instead.
    if (o && shownOffers.size >= 1) { shownOffers.add(id); continue; }
    if (o) { shownOffers.add(id); ui.modal = { kind: 'offer', id }; offerPoppedAt = performance.now(); shop.trackShown(o); return; }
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
  // (its resting height: it may still be sliding in). Aim a little above the building's platform, 56% down its box.
  const sheet = app.querySelector<HTMLElement>('.bsheet');
  const visible = sheet ? Math.max(80, city.clientHeight - sheet.offsetHeight) : city.clientHeight;
  const aim = r.top + r.height * 0.56;
  const left = city.scrollLeft + r.left - c.left + r.width / 2 - city.clientWidth / 2;
  const top = city.scrollTop + aim - c.top - (sheet ? visible / 2 : city.clientHeight * 0.45);
  city.scrollTo({ left, top, behavior: smooth ? 'smooth' : 'auto' });
}

let heardBuilds = -1;
/** The tab the page was last drawn for: a render of the same tab morphs the page instead of replacing it. */
let morphTab: string | null = null;
function render() {
  setFleetSkin(lookOf(state).skin);
  // Atmosphere: the ambience follows the screen; a finished upgrade rings out once.
  setAmbienceScene(ui.tab === 'map' ? 'trench' : ui.tab === 'sublevel' ? 'depths' : 'dome');
  const builds = state.stats.buildsCompleted ?? 0;
  if (heardBuilds >= 0 && builds > heardBuilds) playUi('built');
  heardBuilds = builds;
  noteCompletions(state); // finished training / research / upgrades leave a bubble over their building (ui/loopsui.ts)
  noteQueues(state); // remember which slot each timer on screen sits in (see liveQueue)
  shop.freeForOwner = freePacksOn(state);
  trackTab();
  const stripX = app.querySelector('.hs-strip')?.scrollLeft;
  app.querySelectorAll<HTMLElement>('[data-keep]').forEach((el) => scrollMemo.set(el.dataset.keep!, { l: el.scrollLeft, t: el.scrollTop }));
  if (state.tutorial.done && !tutDoneSeen) { tutDoneSeen = true; toast('Tutorial complete! Stipend: 100 Crystals · 200 ALLOY · 15m Hydro-Accelerators'); }
  popBreachNotice();
  popWelcome();
  popQueuedOffer();
  noteStormSchedule();
  noteBuilds();
  sea.mod?.setScanBonus(sysScanPct(state));
  noteEventSeen();
  const badges = badgeCounts();
  if (ui.tab === 'research') openEngineering();
  if (ui.tab === 'barracks') openFleet('drydock');
  // The Trench Map stays mounted across renders (keepWorld). A tap that only changes the selection or a panel does not
  // even generate the world layer again (soft); any other render on the map (the 15-second refresh, a march, a popup)
  // generates it and swaps in only the pins that changed. Rebuilding it wholesale re-created the seabed canvas, some
  // 1,300 nodes and 200 pictures, and the map and HUD went blank for a moment — right when a pinch ended, since the
  // renders that waited out the gesture all landed then.
  const liveWorld = ui.tab === 'map' && !ui.relocating && sea.mod ? app.querySelector<HTMLElement>('.sea-world') : null;
  const softNow = softMap && !!liveWorld;
  softMap = false;
  let main = '';
  switch (ui.tab) {
    case 'base': main = baseView(state, ui, badges); break;
    case 'quests': main = lazyHtml('screens', (M) => M.questsView(state, ui)); break;
    case 'events': main = lazyHtml('screens', (M) => M.eventsView(state, ui)); break;
    case 'sublevel': main = lazyHtml('screens', (M) => M.sublevelView(state, ui)); break;
    case 'heroes': main = lazyHtml('screens', (M) => M.heroesView(state, ui)); break;
    case 'map': main = mapView(state, ui, softNow); break;
    case 'covenant': main = lazyHtml('screens', (M) => M.covenantView(state, ui)); break;
    case 'raids': main = lazyHtml('screens', (M) => M.raidsView(state, ui)); break;
    case 'store': main = lazyHtml('store', (M) => M.storeView(state, ui, shop)); break;
    case 'backpack': main = lazyHtml('screens', (M) => M.backpackView(state, ui)); break;
    case 'commander': main = lazyHtml('screens', (M) => M.commanderView(state, ui, !!installPrompt)); break;
  }
  // Keep keyboard focus (and the caret) in text fields across re-renders, e.g. while chat refreshes.
  const focused = document.activeElement as HTMLInputElement | null;
  const focusKey = focused?.dataset?.input && focused.type === 'text' ? focused.dataset.input : null;
  const caret = focusKey ? [focused!.selectionStart, focused!.selectionEnd] as const : null;
  const withQueues = ui.tab === 'base' || ui.tab === 'map';
  const html = `${hudTop(state, ui)}${alertBar(state, ui)}
    <div class="screen-wrap tab-${ui.tab}"><main class="screen screen-${ui.tab}">${main}</main>
      ${alertRail(state, ui)}${withQueues && !(ui.tab === 'base' && (ui.sheet || ui.eng || ui.fleet)) ? questPill(state, ui) : ''}${withQueues && !ui.fleet ? queuesDrawer(state, ui) : ''}${ui.tab === 'base' ? engineeringOverlay(state, ui.eng) : ''}${ui.tab === 'base' && ui.fleet ? (ui.fleet.view === 'drydock' ? drydockOverlay(state, ui.fleet, ui.trainCount) : medbayOverlay(state, ui.repairN)) : ''}</div>
    ${withQueues || ui.tab === 'quests' || ui.tab === 'store' || ui.tab === 'backpack' || ui.tab === 'commander' || ui.tab === 'covenant' ? '' : questPill(state, ui, true)}${ui.tab === 'covenant' ? '' : miniChat(state, ui)}${bottomDock(state, ui, badges)}${chatDrawer(state, ui)}${modalHtml(state, ui, shop)}`;
  // Soft map render: the selection is carried across to the live world. If the trees do not line up, the soft
  // HTML has no map contents to fall back on, so render again in full.
  // The Events pill strip scrolls sideways: keep where the player left it across re-renders, else bring the open pill into view.
  const evScroll = app.querySelector<HTMLElement>('.ev-strip')?.scrollLeft;
  if (liveWorld) { if (!keepWorld(html, liveWorld, !softNow)) { liveWorld.remove(); render(); return; } }
  else if (morphTab === ui.tab && ui.tab !== 'map' && app.firstChild) {
    // The same screen again: patch only what changed (ui/morph.ts), so pictures, open overlays and scroll positions stay put.
    morphHtml(app, html, (f) => { tintWarmEmoji(f); translateTree(f); });
  } else { app.innerHTML = html; if (ui.tab === 'map') noteMapSources(); }
  morphTab = ui.tab;
  tintWarmEmoji(app);
  translateTree(app);
  watchOverlays();
  const evStrip = app.querySelector<HTMLElement>('.ev-strip'), evOn = evStrip?.querySelector<HTMLElement>('.on');
  if (evStrip) evStrip.scrollLeft = evScroll ?? (evOn ? Math.max(0, evOn.offsetLeft - (evStrip.clientWidth - evOn.offsetWidth) / 2) : 0);
  markPending();
  // Building sheet: leave room to pan the city's bottom row clear of it (set before scroll positions are restored).
  let city = ui.tab === 'base' ? app.querySelector<HTMLElement>('.city') : null;
  const sheetEl = city && ui.sheet ? app.querySelector<HTMLElement>('.bsheet') : null;
  if (city && sheetEl) city.style.setProperty('--sheet-h', `${sheetEl.offsetHeight}px`);
  // The painted Dominion: its scene (kept across renders) moves into the new .citypd and catches up with the state.
  const city3d = city?.classList.contains('citypd') ? city : null;
  if (city3d) mountPainted(city3d, state, dominionOpts(state, ui));
  if (city3d) city = null;
  if (city) applyCityZoom(city);
  app.querySelectorAll<HTMLElement>('[data-keep]').forEach((el) => {
    const m = scrollMemo.get(el.dataset.keep!);
    if (el.dataset.keep === 'city') {
      if (city3d) { if (centerCityOn) { focusPainted(centerCityOn, true, sheetEl?.offsetHeight ?? 0); centerCityOn = null; } return; }
      if (!m || centerCityOn) { centerCity(el, centerCityOn ?? 'p_magmacore', !!m); centerCityOn = null; return; }
    }
    if (m) { el.scrollLeft = m.l; el.scrollTop = m.t; }
  });
  // Sea life around the dome: its spawn timer runs only while the painted Dominion is the screen showing (the 3D view has its own).
  setSwimActive(ui.tab === 'base' && !city3d);
  // Pan the tapped structure into view above the sheet, once per selection.
  if ((city || city3d) && sheetEl) {
    if (sheetFitFor !== ui.selectedPlot) { sheetFitFor = ui.selectedPlot; if (city3d) focusPainted(ui.selectedPlot, true, sheetEl.offsetHeight); else if (city) centerCity(city, ui.selectedPlot, true); }
  } else sheetFitFor = null;
  // The hero just pulled from the Relay: glow their roster card and bring it into view (once).
  if (heroFlash) {
    const card = ui.tab === heroFlash.tab && Date.now() < heroFlash.until ? app.querySelector<HTMLElement>(heroFlash.sel) : null;
    if (!card) { if (Date.now() >= heroFlash.until || ui.tab !== heroFlash.tab) heroFlash = null; }
    else { card.classList.add('hr-flash'); if (!heroFlash.scrolled) { heroFlash.scrolled = true; card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
  }
  const strip = app.querySelector<HTMLElement>('.hs-strip');
  if (strip) {
    if (stripX != null) strip.scrollLeft = stripX;
    const sel = strip.querySelector<HTMLElement>('.sel');
    if (sel && (sel.offsetLeft < strip.scrollLeft || sel.offsetLeft + sel.offsetWidth > strip.scrollLeft + strip.clientWidth)) strip.scrollTo({ left: sel.offsetLeft - strip.clientWidth / 2 + sel.offsetWidth / 2, behavior: 'smooth' });
  }
  // Strips that scroll sideways (Depths stages, the Shop's row of shops) keep the picked button in view.
  for (const row of app.querySelectorAll<HTMLElement>('.xs-strip, .shop-tabs, .sub-tabs, .ch-nav, .xt-row, .seg-tabs')) {
    const on = row.querySelector<HTMLElement>('.on');
    if (on && (on.offsetLeft < row.scrollLeft || on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2;
  }
  if (focusKey) {
    const el = app.querySelector<HTMLInputElement>(`[data-input="${focusKey}"]`);
    if (el) { el.focus(); if (caret) el.setSelectionRange(caret[0], caret[1]); }
  }
  const log = app.querySelector('.chat-log'); if (log) log.scrollTop = log.scrollHeight;
  // The full chat on screen counts as reading its channel: its purple mention pulse clears.
  if (log && ui.chat.channel !== 'system') markSeen(ui.chat, ui.chat.channel, latestAt(ui.chat.channel));
  if (scrollAfter) { app.querySelector(scrollAfter)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); scrollAfter = null; }
  if (hudPulse.length && !ui.modal) { for (const el of app.querySelectorAll<HTMLElement>(hudPulse.join(','))) el.classList.add('hr-pulse'); hudPulse = []; }
  // The map's side buttons sit under the alert row: tell the stylesheet how tall the row is.
  if (ui.tab === 'map') { const rail = app.querySelector<HTMLElement>('.alert-rail'), wrap = app.querySelector<HTMLElement>('.screen-wrap'); wrap?.style.setProperty('--rail-h', `${rail ? rail.offsetHeight + 8 : 0}px`); }
  installVeilArt();
  mountCrop(app);
  updateSonar();
  document.body.classList.toggle('map-tab', ui.tab === 'map'); // the HUD bar over the map drops its shadows (styles.css)
  if (ui.tab === 'map' && !sea.mod) void loadSea(); else sea.mod?.mountSeaMap(state, softNow);
  mountKillCam(state);
  powerTick(A.totalPower(state));
}

// ---- Dominion city zoom: pinch or wheel. The deck's size follows --cz (styles.css): one ground unit is 0.5px × --cz. ----
// The city pans over the Dome deck (ui/dome.ts GROUND). The scroll box stops at its edges, and the zoom floor is the
// scale at which the deck still covers the whole view, so no pan or zoom ever shows empty space.
const CITY_ZOOM_MAX = 1.6, CITY_ZOOM_DEFAULT = 0.36, CITY_ZOOM_KEY = 'ad.city.zoom6';
/** Below these zooms the nameplates drop their names (icon and level stay), then the lock plates and effects go too. */
const CITY_ZOOM_FAR = 0.3, CITY_ZOOM_VFAR = 0.2;
let cityZoom = (() => { try { const v = Number(localStorage.getItem(CITY_ZOOM_KEY)); return v > 0 && v <= CITY_ZOOM_MAX ? v : CITY_ZOOM_DEFAULT; } catch { return CITY_ZOOM_DEFAULT; } })();
/** The furthest the city may zoom out on this screen: the deck exactly covering the view (styles.css sizes it from the same numbers). */
function cityZoomFloor(city: HTMLElement): number {
  return Math.max(city.clientWidth / (GROUND.w * 0.5), city.clientHeight / (GROUND.h * 0.5)) + 0.002;
}
function applyCityZoom(city: HTMLElement) {
  // A draw while the page has no size (app in the background, mid-rotation) must not touch the zoom: 0 / 0 here
  // would leave it NaN for the rest of the visit, and the painting, sized from it, would collapse to nothing.
  if (!Number.isFinite(cityZoom)) cityZoom = CITY_ZOOM_DEFAULT;
  if (city.clientWidth > 0 && city.clientHeight > 0) cityZoom = Math.min(CITY_ZOOM_MAX, Math.max(cityZoomFloor(city), cityZoom));
  city.style.setProperty('--cz', cityZoom.toFixed(4));
  // Far out, nameplates drop their names (icon and level stay) and locked plates step back.
  city.classList.toggle('far', cityZoom < CITY_ZOOM_FAR);
  city.classList.toggle('vfar', cityZoom < CITY_ZOOM_VFAR);
}
/** Zoom the city so the point of the deck under (px, py) (view coordinates) stays under it. */
function zoomCity(city: HTMLElement, z: number, px: number, py: number) {
  const stage = city.querySelector<HTMLElement>('.deck-ground'); if (!stage) return;
  const fx = (city.scrollLeft + px - stage.offsetLeft) / stage.offsetWidth, fy = (city.scrollTop + py - stage.offsetTop) / stage.offsetHeight;
  cityZoom = z; applyCityZoom(city);
  city.scrollLeft = stage.offsetLeft + fx * stage.offsetWidth - px; city.scrollTop = stage.offsetTop + fy * stage.offsetHeight - py;
  scrollMemo.set('city', { l: city.scrollLeft, t: city.scrollTop });
  try { localStorage.setItem(CITY_ZOOM_KEY, cityZoom.toFixed(3)); } catch { /* private mode: kept for this visit */ }
}
app.addEventListener('wheel', (ev) => {
  const city = (ev.target as HTMLElement).closest<HTMLElement>('.city'); if (!city) return;
  ev.preventDefault();
  const r = city.getBoundingClientRect();
  zoomCity(city, cityZoom * Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
}, { passive: false });
// Two fingers: zoom about their midpoint and carry the view with it. One finger still pans natively.
let cityPinch: { d: number; x: number; y: number } | null = null;
const pinchOf = (ev: TouchEvent, city: HTMLElement) => { const a = ev.touches[0], b = ev.touches[1], r = city.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
app.addEventListener('touchstart', (ev) => {
  const city = (ev.target as HTMLElement).closest<HTMLElement>('.city');
  cityPinch = city && ev.touches.length === 2 ? pinchOf(ev, city) : null;
}, { passive: true });
app.addEventListener('touchmove', (ev) => {
  const city = (ev.target as HTMLElement).closest<HTMLElement>('.city');
  if (!city || !cityPinch || ev.touches.length !== 2) return;
  if (ev.cancelable) ev.preventDefault();
  const now = pinchOf(ev, city);
  city.scrollLeft -= now.x - cityPinch.x; city.scrollTop -= now.y - cityPinch.y;
  if (cityPinch.d > 0) zoomCity(city, cityZoom * (now.d / cityPinch.d), now.x, now.y);
  cityPinch = now; cityDragged = true;
}, { passive: false });
app.addEventListener('touchend', (ev) => { if (ev.touches.length < 2) cityPinch = null; }, { passive: true });

// The building drawer: a short swipe down on its header puts it away (as do its close button and a tap on the city).
let sheetSwipeY: number | null = null;
app.addEventListener('touchstart', (ev) => { sheetSwipeY = (ev.target as HTMLElement).closest('.bsheet .bs-head, .bsheet .bs-grip') ? ev.touches[0].clientY : null; }, { passive: true });
app.addEventListener('touchend', (ev) => {
  if (sheetSwipeY == null) return;
  const dy = ev.changedTouches[0].clientY - sheetSwipeY; sheetSwipeY = null;
  if (dy > 36 && ui.sheet) { ui.sheet = false; render(); }
}, { passive: true });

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
  document.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => { const left = Math.max(0, Number(el.dataset.until) - state.now); el.textContent = el.dataset.fmt === 'hm' ? stormClock(left) : fmtTime(left / 1000); });
  // Ghost Veil countdowns: HH:MM:SS, or DDd HHh beyond a day.
  document.querySelectorAll<HTMLElement>('[data-veil]').forEach((el) => { el.textContent = G.veilClock(Number(el.dataset.veil) - state.now); });
  // Thermal Breach: burn clocks, hull gauges and the Extinguish / Repair prices.
  refreshBreach(document, state);
  document.querySelectorAll<HTMLElement>('[data-bar]').forEach((el) => {
    const [a, b] = el.dataset.bar!.split(',').map(Number);
    el.style.width = `${Math.min(100, Math.max(0, ((state.now - a) / (b - a)) * 100))}%`;
  });
  sea.mod?.refreshSeaMap(state);
}

function persist() {
  save(store, state, SAVE_KEY);
  try { store?.set(WALL_KEY, String(Date.now())); store?.set(AWAY_KEY, JSON.stringify({ at: Date.now(), res: pickRes(state) })); } catch { /* ignore */ }
}

/**
 * Welcome Back: what the dome produced while the commander was away. persist() keeps the last resource totals and
 * when they were seen; coming back after 5+ minutes, the difference is shown with a CLAIM button (production is
 * banked by the economy as it happens: the sheet is the moment it is collected and counted).
 */
const AWAY_KEY = 'ad.away', WELCOME_MIN_MS = 5 * 60_000;
const WELCOME_RES = ['obsidian', 'ventgas', 'rations', 'orichalcum'] as const;
const pickRes = (s: GameState) => Object.fromEntries(WELCOME_RES.map((r) => [r, Math.floor(s.resources[r] ?? 0)]));
let pendingWelcome: import('./ui/engage').WelcomeBack | null = null;
function checkWelcome() {
  let seen: { at: number; res: Record<string, number> } | null = null;
  try { const raw = store?.get(AWAY_KEY); seen = raw ? JSON.parse(raw) : null; } catch { seen = null; }
  if (!seen || !seen.at) return;
  const awayMs = Date.now() - seen.at;
  if (awayMs < WELCOME_MIN_MS) return;
  const gains: Record<string, number> = {};
  for (const r of WELCOME_RES) { const d = Math.floor((state.resources[r] ?? 0) - (seen.res?.[r] ?? 0)); if (d > 0) gains[r] = d; }
  // Seen now: a second check (another resume) counts from here.
  try { store?.set(AWAY_KEY, JSON.stringify({ at: Date.now(), res: pickRes(state) })); } catch { /* ignore */ }
  if (!Object.keys(gains).length) return;
  pendingWelcome = { awayMs, gains };
  if (popWelcome()) render();
}
/** Show Welcome Back once nothing else is up (the Re-Supply crate, a tutorial step or a reward card goes first). */
function popWelcome(): boolean {
  if (!pendingWelcome || ui.modal || !state.introSeen || !state.tutorial.done) return false;
  ui.modal = { kind: 'welcomeback', w: pendingWelcome }; pendingWelcome = null; return true;
}

/** The fleet the composer describes: the clamped squad and the picked heroes still in port. */
const fleetArgs = () => [sanitizeSquad(state, clampSquad(state, ui.march)), fleetHeroes(state, ui.marchHeroes)] as const;
async function launch(target: { type: 'monster' | 'tile'; id: string }, shatter = false) {
  const rally = target.type === 'monster' && SEA_MONSTERS.find((b) => b.id === target.id.split(':')[0])?.rally;
  const r = await exec('march', target.type, target.id, ...fleetArgs(), shatter);
  if (veilAsk(r, 'attacktile', target.id)) return;
  result(r, rally ? '📯 Rally mustering: members have 5 minutes to join' : 'Fleet launched');
  if (r.ok) playUi('launch');
  if (r.ok) { ui.marchHeroes = []; ui.selectedTile = null; }
}
/**
 * Ghost Veil: a hostile act by a veiled Commander comes back refused with VEIL_CONFIRM once everything else about it
 * is valid. Hold the action and show the shatter warning; SHATTER & PROCEED runs it again with the go-ahead.
 */
function veilAsk(r: { ok: boolean; reason?: string } | null | undefined, act: string, v: string): boolean {
  if (!r || r.ok || r.reason !== G.VEIL_CONFIRM) return false;
  ui.modal = { kind: 'veilshatter', act, v };
  return true;
}
/**
 * Truce / NAP: an attack on a Covenant you hold a Truce with asks first. Returns true when the warning was raised
 * (TRUCE PROCEED runs the action again with the go-ahead).
 */
function truceAsk(act: string, v: string, tag: string | undefined | null): boolean {
  if (!tag || accordOf(state, tag) !== 'truce') return false;
  ui.modal = { kind: 'truceconfirm', act, v, tag };
  return true;
}
/** The Covenant tag behind an attack target, for the Truce check. */
function attackTag(act: string, v: string): string | undefined {
  if (act === 'attacktile') { const t = tileById(state.world, v); return t ? pactTag(state, t.owner) : undefined; }
  if (act === 'raid') return pvpTargets(state).find((x) => x.id === v)?.covenant;
  if (act === 'gather') { const n = nodeById(state, v); const o = n && occupantAt(state, n, state.now, true); return o && o.side === 'rival' ? o.tag : undefined; }
  return undefined;
}
/** Scout, raid or march on a rival dome / The Sunken Citadel; `shatter` is the veiled Commander's go-ahead. */
async function hostile(act: string, v: string, shatter = false, truceOk = false) {
  if (!shatter && !truceOk && (act === 'attacktile' || act === 'raid') && truceAsk(act, v, attackTag(act, v))) return;
  switch (act) {
    case 'attacktile': await launch({ type: 'tile', id: v }, shatter); break;
    case 'scout': { const r = await exec('scout', v, shatter); if (!veilAsk(r, act, v)) result(r, 'Scout report in'); break; }
    case 'raid': {
      const [q, hs] = fleetArgs();
      const r = await exec('raid', v, q, hs[0] ?? '', shatter);
      if (veilAsk(r, act, v)) break;
      result(r, 'Raid launched'); if (r.ok) ui.marchHeroes = [];
      break;
    }
    case 'scoutreal': {
      const r = await net<Res & { intel?: Intel }>('ad_scout', { target: v, shatter });
      if (veilAsk(r?.result, act, v)) break;
      if (r?.result?.ok && r.intel && ui.net) { ui.net.intel[v] = r.intel; toast('Scout report in'); } else if (r) toast(r.result?.reason ?? 'Scouting failed', true);
      break;
    }
    case 'raidreal': {
      const [q, hs] = fleetArgs();
      const r = await net<Res>('ad_raid', { target: v, squad: q, hero: hs[0] ?? '', shatter });
      if (veilAsk(r?.result, act, v)) break;
      if (r?.result?.ok) { toast('Raid launched — they have been warned'); ui.marchHeroes = []; void loadTargets(); } else if (r) toast(r.result?.reason ?? 'Raid failed', true);
      break;
    }
  }
}
const battle = (r: CommandResult) => {
  if (!r.ok) { toast(r.reason ?? 'Not possible', true); return; }
  const rep = state.reports[0];
  if (rep?.scene && watchable(rep)) { seenReports.add(rep.id); showBattle(rep); } else { ui.modal = { kind: 'report' }; }
  void exec('reportsread');
};

/** Battle scenes: every fight with a scene plays out in the animated overlay; reports that land while one is open queue up. */
const seenReports = new Set((state.reports ?? []).map((r) => r.id));
const battleQueue: string[] = [];
function showBattle(r: CombatReport, next?: () => void) {
  // A battle watched from another screen closes back onto that screen; only one opened on the map returns to it.
  const onMap = ui.tab === 'map';
  ui.modal = null; render();
  // The scene's code is its own chunk, fetched the first time a battle is watched (and precached by the service
  // worker). If it cannot be fetched (offline before it was ever cached) the written report opens instead.
  battleLoading = true;
  void import('./ui/battle').then(({ openBattle }) => { battleLoading = false; openBattle(r, {
    toMap: () => { ui.modal = null; if (onMap) { ui.eng = null; ui.fleet = null; ui.sheet = false; ui.tab = 'map'; } render(); },
    closeLabel: onMap ? 'Return to Trench Map' : 'Close',
    next,
    report: (id) => { ui.modal = { kind: 'reportview', id }; render(); },
    closed: () => { sea.mod?.releaseEngaged(); render(); window.setTimeout(nextQueuedBattle, 400); },
  }); }).catch(() => { battleLoading = false; sea.mod?.releaseEngaged(); ui.modal = { kind: 'reportview', id: r.id }; render(); });
}
let battleLoading = false;
/** The fleet behind a fresh hunt report, still at (or just leaving) the monster it reached. */
function huntMarch(r: CombatReport) {
  if (state.now - r.at > 15_000) return undefined;
  // A Strata Pocket contest your squad started on arrival (a rival reaching your pocket opens the battle view directly).
  if (r.kind === 'contest' && r.title.startsWith('Pocket Contest')) return state.marches.find((m) => m.target.type === 'node' && Math.abs(m.arriveAt - r.at) < 5_000);
  const id = r.scene?.monster;
  if (!id || (r.kind !== 'hunt' && r.kind !== 'rally')) return undefined;
  return state.marches.find((m) => m.target.type === 'monster' && m.target.id === id && Math.abs(m.arriveAt - r.at) < 5_000);
}
/**
 * Sea Monster hunts, rallies on a monster and Strata Pocket contests play out where they happen on the Trench Map
 * (ui/seamap.ts mapEncounter): never a separate battle screen, never a camera move, never a card in the way. When the
 * battle has played, a short notice names the result and offers the report. Off the map, the notice comes at once.
 */
const isMapBattle = (r: CombatReport) => r.kind === 'hunt' || r.kind === 'rally' || (r.kind === 'contest' && r.title.startsWith('Pocket Contest'));
function battleNotice(r: CombatReport) {
  const got = r.won && r.loot.length ? ` · ${r.loot.slice(0, 2).map((g) => grantText(g)).join(', ')}${r.loot.length > 2 ? '…' : ''}` : '';
  notice(`${r.title}: ${r.won ? 'victory' : 'defeat'}${got}`, 'Report', () => { ui.modal = { kind: 'reportview', id: r.id }; render(); });
}
function huntOnMap(r: CombatReport): boolean {
  const M = sea.mod, m = huntMarch(r);
  if (!M || !m) return false;
  const ok = M.mapEncounter(state, m, r, { done: (rep) => { M.releaseEngaged(m.spawn); battleNotice(rep); if (ui.tab === 'map') render(); } });
  if (ok && r.kind === 'contest' && ui.tab === 'map') render(); // put the rival's submarine back on its berth for the clash
  return ok;
}
function nextQueuedBattle() {
  if (battleOpen() || battleLoading || document.hidden) return;
  while (battleQueue.length) {
    const r = state.reports.find((x) => x.id === battleQueue.shift());
    if (r) { showBattle(r); return; }
  }
}
/** New reports from marches resolving: hunts, rallies and contests play on the map; sieges, raids and beacons open their scene. */
function watchNewReports() {
  const fresh = (state.reports ?? []).filter((r) => !seenReports.has(r.id));
  if (!fresh.length) return;
  fresh.forEach((r) => seenReports.add(r.id));
  const recent = fresh.filter((r) => r.scene && watchable(r) && r.kind !== 'sublevel' && r.kind !== 'bounty' && state.now - r.at < 120_000).reverse();
  // Map battles: each plays at its own spot (several at once are fine), or, if it cannot be shown, its notice comes now.
  for (const r of recent.filter(isMapBattle)) if (!(ui.tab === 'map' && huntOnMap(r))) battleNotice(r);
  const show = recent.filter((r) => !isMapBattle(r)).slice(-3);
  if (!show.length) return;
  // Off the map, or in the middle of something: do not take over the screen. A notice offers the replay, and the
  // report waits (unread) under Reports.
  if (ui.tab !== 'map' || ui.modal || ui.sheet || ui.eng || ui.fleet) {
    const last = show[show.length - 1];
    notice(show.length > 1 ? `${show.length} battle reports are in` : `${last.title}: ${last.won ? 'victory' : 'defeat'}`, 'Watch', () => showBattle(last));
    render();
    return;
  }
  battleQueue.push(...show.map((r) => r.id));
  nextQueuedBattle();
}
const xpUi = () => (ui.xp ??= newExpUi());
const EXP_MANUAL_KEY = 'abysmal-dominion.exp-manual';
/** Open a live Sub-Level battle for stage g. Its taps are sent afterwards; the game (or server) decides the result. */
async function openExp(g: number) {
  if (!X.squadUnits(state).length) { toast('Put at least one hero in your squad', true); ui.modal = { kind: 'xsquad', draft: [...X.formation(state)], pick: 0, g }; render(); return; }
  let M: typeof import('./ui/expbattle');
  try { M = await import('./ui/expbattle'); } catch { toast('Could not load the battle. Check your connection.', true); return; }
  const st = stageDef(g);
  M.openExpBattle({
    battle: X.battleFor(state, g, { manual: true }), head: { label: st.label, name: st.name, hue: 190 + (st.chapter * 23) % 80, seed: st.chapter * 13 + 5, depth: depthText(g) }, winHerald: st.kind === 'normal' ? 'DEPTH SECURED' : 'STRATUM BREACHED',
    canSkip: X.canQuick(state, g), skipLocked: 'Skip opens when your squad is well above the recommended power', manual: localStorage.getItem(EXP_MANUAL_KEY) === '1', backLabel: 'Back to the strata', nextStep: () => (state.tutorial.done ? null : P.TUTORIAL[state.tutorial.step]?.short ?? null),
    submit: async (taps) => {
      const r = await exec('xfight', g, 'manual', taps); render();
      if (!r.ok) return { ok: false, reason: r.reason };
      const first = r.name === 'first';
      return {
        ok: true, won: r.won, title: r.won ? (st.kind === 'normal' ? 'Depth Secured' : 'Stratum Breached') : 'Pushed Back', grants: first ? st.firstClear : [], grantsLabel: 'First clear',
        lines: r.won ? (first ? undefined : ['Already cleared: replays give no rewards.']) : ['The squad was pushed back. Retries are free.', lossTip(g)],
        hint: !r.won && X.showUpgradeHint(state), next: r.won ? 'NEXT STAGE →' : undefined, stronger: !r.won,
      };
    },
    next: () => { xpUi().sel = null; void openExp(X.exp(state).stage + 1); },
    retry: () => { void openExp(g); },
    act: (a, v) => pressAct(a, v),
    closed: () => render(),
    setManual: (on) => localStorage.setItem(EXP_MANUAL_KEY, on ? '1' : '0'),
  });
}
// ---------------- Trench Ops ----------------
const opsUi = () => xpUi().ops;
async function loadCrucibleTargets() {
  const r = await net<{ opponents: Ar.CrucibleOpponent[] }>('ad_crucible_targets');
  if (r) { opsUi().real = r.opponents ?? []; render(); }
}
async function loadTrialBoard() {
  const r = await net<TrialBoardView>('ad_trial_board');
  if (r) { opsUi().board = r; render(); }
}
type BattleMod = typeof import('./ui/expbattle');
async function battleModule(): Promise<BattleMod | null> {
  try { return await import('./ui/expbattle'); } catch { toast('Could not load the battle. Check your connection.', true); return null; }
}
const battleCommon = (retry: () => void) => ({
  manual: localStorage.getItem(EXP_MANUAL_KEY) === '1', next: () => render(), retry,
  act: (a: string, v: string) => pressAct(a, v), closed: () => render(), setManual: (on: boolean) => localStorage.setItem(EXP_MANUAL_KEY, on ? '1' : '0'),
});
/** An Crucible challenge: a simulated challenger through the command table, a real commander through ad_crucible_fight. */
async function openCrucible(idx: number) {
  const opp = crucibleList(state, opsUi())[idx];
  if (!opp) return;
  if (!Ar.attackUnits(state).length) { toast('Put at least one hero in your attack squad', true); return; }
  const M = await battleModule(); if (!M) return;
  M.openExpBattle({
    ...battleCommon(() => void openCrucible(idx)),
    battle: Ar.crucibleBattle(state, opp), head: { label: 'Crucible', name: `vs ${opp.name}`, hue: 265, seed: 41 + idx },
    canSkip: true, backLabel: 'Back to the Crucible',
    submit: async (taps) => {
      let r: { ok: boolean; reason?: string; won?: boolean; delta?: number; tokens?: number };
      if (opp.real) {
        const res = await net<{ result: typeof r }>('ad_crucible_fight', { target: opp.id.slice(5), taps });
        if (!res) return { ok: false, reason: 'The game server did not answer' };
        r = res.result;
      } else {
        const c = await exec('ocrucible', idx, taps);
        const [delta, tokens] = (c.name ?? '0:0').split(':').map(Number);
        r = { ok: c.ok, reason: c.reason, won: c.won, delta, tokens };
      }
      render();
      if (!r.ok) return { ok: false, reason: r.reason };
      const d = r.delta ?? 0;
      return { ok: true, won: r.won, lines: [`Rating ${d >= 0 ? '+' : ''}${d} · now ${fmtNum(state.crucible.rating)} (${Ar.TIERS[Ar.tierOf(state.crucible.rating)].name})`, ...(r.tokens ? [`+${r.tokens} Crucible Tokens`] : [])] };
    },
  });
}
const frUi = () => (opsUi().freighter ??= newFreighterUi());
const rgUi = () => (opsUi().rig ??= newRigUi());
const drUi = () => (opsUi().directive ??= newDirectiveUi());
const vtUi = () => (opsUi().vault ??= newVaultUi());
/** Online: the Covenant roster (less you) is the Visit list. */
async function loadVaultRoster() {
  if (!gameServer || !ui.net) return;
  if (!ui.net.covenants) await loadCovenants();
  vtUi().roster = (ui.net?.covenants?.mine?.roster ?? []).filter((m) => !m.you).map((m) => ({ id: m.id, name: m.name, power: m.power }));
  render();
}
async function openVault(id: string, name: string, power: number) {
  const vu = vtUi();
  ui.modal = null; ui.tab = 'sublevel'; xpUi().mode = 'vault'; vu.tab = 'visit'; forgetPaneScroll();
  if (gameServer) {
    const r = await net<VaultVisit>('ad_vault_view', { target: id });
    if (r) vu.view = r;
  } else {
    const v = Vt.neighbourVault(id, power || A.totalPower(state));
    const tag = covMembers(state, A.totalPower(state)).some((m) => m.id === id) ? state.covenant?.tag ?? '' : '';
    vu.view = { id, name, tag, vault: v, rating: Vt.rating(v), pinged: Vt.vault(state).day === Math.floor(state.now / 86_400_000) && Vt.vault(state).sent.includes(id) };
  }
}
async function loadDirectiveBoard() {
  if (!gameServer) return;
  const r = await net<DirectiveBoard>('ad_directive_board');
  if (r) { drUi().board = r; render(); }
}
async function loadSurge() {
  if (!gameServer || !state.pact?.id) return;
  const r = await net<SurgeView>('ad_surge_status');
  if (r) { opsUi().surge = r; render(); }
}
async function loadFreighterTargets() {
  const r = await net<{ rivals: Fr.RivalFreighter[] }>('ad_freighter_targets');
  if (r) { frUi().real = r.rivals ?? []; render(); }
}
type RaidRes = { ok: boolean; reason?: string; won?: boolean; took?: Grant[] };
/** The battle for an ambush or a Revenge Raid: the same seeded fight the rules (and the server) play. */
async function openRaidBattle(target: Fr.RivalFreighter, retry: () => void, send: (taps: Tap[]) => Promise<RaidRes>, revenge = false) {
  if (!Fr.strikeUnits(state).length) { toast('Put at least one hero in your Strike Squad', true); return; }
  const M = await battleModule(); if (!M) return;
  M.openExpBattle({
    ...battleCommon(retry),
    battle: Fr.raidBattle(state, target.units, target.id), head: { label: revenge ? 'Revenge Raid' : 'Ambush', name: `vs ${target.captain}`, hue: 200 + target.tier * 30, seed: 53 + target.tier },
    canSkip: true, backLabel: 'Back to the Shipping Lane', winHerald: 'CARGO SEIZED',
    submit: async (taps) => {
      const r = await send(taps); render();
      if (!r.ok) return { ok: false, reason: r.reason };
      return r.won
        ? { ok: true, won: true, title: 'Cargo Seized', grants: r.took ?? [], grantsLabel: '20% of the cargo' }
        : { ok: true, won: false, title: 'Ambush Repelled', lines: [`${target.captain}'s escort held. ${revenge ? 'The Revenge Raid is spent.' : 'The permit is spent.'}`] };
    },
  });
}
async function openAmbush(idx: number) {
  const target = laneList(state, frUi())[idx];
  if (!target) return;
  await openRaidBattle(target, () => void openAmbush(idx), async (taps) => {
    if (target.real && target.owner) {
      const res = await net<{ result: RaidRes }>('ad_freighter_raid', { target: target.owner, fid: target.id.split(':')[2], taps });
      return res ? res.result : { ok: false, reason: 'The game server did not answer' };
    }
    const botIdx = Fr.botRivals(state).findIndex((b) => b.id === target.id);
    const c = await exec('ofrraid', botIdx, taps);
    return { ok: c.ok, reason: c.reason, won: c.won, took: c.ok && c.won ? Fr.freighter(state).log[0]?.grants : [] };
  });
}
async function openRevenge(entryId: string) {
  const e = Fr.freighter(state).log.find((x) => x.id === entryId);
  if (!e?.revenge) return;
  if (e.real) {
    const r = await net<{ rivals: Fr.RivalFreighter[] }>('ad_freighter_targets');
    const target = r?.rivals.find((x) => x.owner === e.who);
    if (!target) { toast(`${e.name} has no freighter you can reach right now`, true); return; }
    await openRaidBattle(target, () => void openRevenge(entryId), async (taps) => {
      const res = await net<{ result: RaidRes }>('ad_freighter_raid', { target: e.who, revenge: entryId, taps });
      return res ? res.result : { ok: false, reason: 'The game server did not answer' };
    }, true);
    return;
  }
  const target = Fr.revengeTarget(state, entryId);
  if (!target) return;
  await openRaidBattle(target, () => void openRevenge(entryId), async (taps) => {
    const c = await exec('ofrrevenge', entryId, taps);
    return { ok: c.ok, reason: c.reason, won: c.won, took: c.ok && c.won ? Fr.freighter(state).log[0]?.grants : [] };
  }, true);
}
/** A Deep-Core Dive fight: hull and energy carry on; a win offers a relic draft back on the dive screen. */
async function openDive(nodeId: string) {
  const b = Dv.diveBattle(state, nodeId);
  if (!b) return;
  const M = await battleModule(); if (!M) return;
  const run = Dv.dive(state)!, node = Dv.nodesOf(run).find((n) => n.id === nodeId)!;
  M.openExpBattle({
    ...battleCommon(() => void openDive(nodeId)),
    battle: b, head: { label: `Floor ${run.floor}`, name: node.kind === 'boss' ? 'Floor Guardian' : node.kind === 'elite' ? 'Elite pack' : 'Skirmish', hue: 160 + run.floor * 30, seed: 70 + run.floor * 7 + node.layer },
    canSkip: false, backLabel: 'Back to the dive',
    submit: async (taps) => {
      const r = await exec('odivenode', nodeId, taps); render();
      if (!r.ok) return { ok: false, reason: r.reason };
      const after = Dv.dive(state);
      return r.won
        ? { ok: true, won: true, grants: node.kind === 'boss' ? Dv.FLOOR_REWARD(run.floor) : [], grantsLabel: 'Floor Guardian', lines: [`+${Dv.PEARLS[node.kind as 'skirmish']} Abyssal Pearls`, after?.done ? 'The Deep Core is breached!' : 'Choose a relic on the dive map.'] }
        : { ok: true, won: false, lines: ['The squad fell back. Hull damage stays: swap in fresh heroes, or try again.'] };
    },
  });
}
async function openTrial() {
  if (!X.squadUnits(state).length) { toast('Put at least one hero in your squad', true); return; }
  const M = await battleModule(); if (!M) return;
  const boss = Tr.bossOfDay(dayIndex(state.now));
  M.openExpBattle({
    ...battleCommon(() => void openTrial()),
    battle: Tr.trialBattle(state), head: { label: 'Trial', name: boss.name, hue: boss.id === 'dreadnought' ? 200 : boss.id === 'angler' ? 280 : 175, seed: 97 },
    score: true, canSkip: true, backLabel: 'Back to the Trial',
    submit: async (taps) => {
      const before = Tr.trial(state).chests.length;
      const r = await exec('otrial', taps); render();
      if (!r.ok) return { ok: false, reason: r.reason };
      const o = Tr.trial(state), opened = Tr.THRESHOLDS.filter((t) => o.chests.includes(t.at)).slice(before);
      void loadTrialBoard();
      return { ok: true, won: true, title: `${fmtNum(Number(r.name))} damage`, lines: [`Today's best: ${fmtNum(o.best)}`, `${Tr.TRIAL_ATTEMPTS - o.attempts} attempts left today`], grants: opened.flatMap((t) => t.grants), grantsLabel: 'Damage chests' };
    },
  });
}
const shake = () => { document.body.classList.remove('sn-shake'); void document.body.offsetWidth; document.body.classList.add('sn-shake'); setTimeout(() => document.body.classList.remove('sn-shake'), 500); };

const purchased = (r: { ok: boolean; reason?: string; name?: string }) => {
  if (r.reason === 'payment_cancelled') return false;
  if (r.reason === 'payment_pending') { toast('Payment pending: your pack arrives as soon as the store confirms it.'); return false; }
  if (r.reason === 'store_unavailable') { toast('The store is not available right now. Try again in a moment.', true); return false; }
  toast(r.ok ? `Purchased: ${r.name ?? ''}` : `Purchase failed: ${r.reason === 'insufficient_crystals' ? 'not enough Crystals' : (r.reason ?? '').replace(/_/g, ' ')}`, !r.ok); return r.ok;
};

/**
 * Actions that wait on the server (or start a battle): the tapped button is disabled and shows a spinner and this
 * label until the answer arrives, so it cannot be sent twice.
 */
const PENDING_LABEL: Record<string, string> = {
  recruit: 'Recruiting…', train: 'Training…', repair: 'Repairing…', monster: 'Deploying…', gather: 'Deploying…', rallyjoin: 'Deploying…', rallystart: 'Deploying…',
  attacktile: 'Deploying…', raid: 'Deploying…', raidreal: 'Deploying…', scout: 'Scouting…', scoutreal: 'Scouting…', veilproceed: 'Deploying…',
  bounty: 'Deploying…', expfight: 'Deploying…', crucible: 'Deploying…', confirmbuy: 'Purchasing…', delacctgo: 'Deleting…',
};
/** A little longer than the request timeout (net/server.ts), so the server's own failure message normally arrives first. */
const PENDING_TIMEOUT_MS = REQUEST_TIMEOUT_MS + 1000;
const STORE_SHEET_TIMEOUT_MS = 10 * 60_000;
/** Set by a map tap that cannot change what is in the world (select, open a panel, edit a fleet): see render(). */
let softMap = false;
const SOFT_MAP_ACTS = new Set(['seltile', 'mappanel', 'search', 'srchtab', 'srchkind', 'srchlv', 'srchgo', 'closesheet', 'marchhero', 'marchauto', 'marchclear', 'marchstep', 'marchequal', 'queues', 'motd']);
/**
 * Swap in freshly rendered HTML but leave the live `.sea-world` where it is, still attached: detaching it would
 * make the browser lay the whole map out again, which is most of what a full render costs. So this walks down from
 * the app root to the world; at each level it replaces every sibling of the element on that path with the fresh
 * ones and brings the path element's own attributes up to date. False if the two trees do not line up.
 */
/**
 * Before a soft redraw compares the map's nodes, give the fresh copy what the map keeps on the live labels: the
 * de-clutter classes (ui/seamap.ts declutter) and the dredging line the animation loop keeps current. Labels that did
 * not otherwise change then compare equal and stay where they are, instead of being replaced and shown again in full
 * for a moment.
 */
function carryLabelMarks(live: HTMLElement, fresh: HTMLElement) {
  const LABELS = '.sea-tag, .foe-tag, .ally-tag, .crew-plate';
  const key = (el: Element) => {
    const o = el.closest<HTMLElement>('[data-v], [data-foe], [data-ally]');
    return o ? `${o.dataset.v ?? ''}|${o.dataset.foe ?? ''}|${o.dataset.ally ?? ''}|${el.classList[0]}` : '';
  };
  const had = new Map<string, Element>();
  for (const el of live.querySelectorAll(LABELS)) { const k = key(el); if (k) had.set(k, el); }
  for (const el of fresh.querySelectorAll(LABELS)) {
    const old = had.get(key(el)); if (!old) continue;
    for (const c of ['dc-compact', 'dc-hide']) el.classList.toggle(c, old.classList.contains(c));
  }
  const cargo = new Map<string, HTMLElement>();
  for (const el of live.querySelectorAll<HTMLElement>('.sea-crew .crew-cargo')) cargo.set(`${el.closest<HTMLElement>('.sea-crew')!.dataset.v}|${el.dataset.a}|${el.dataset.r}|${el.dataset.t}`, el);
  for (const el of fresh.querySelectorAll<HTMLElement>('.sea-crew .crew-cargo')) {
    const old = cargo.get(`${el.closest<HTMLElement>('.sea-crew')!.dataset.v}|${el.dataset.a}|${el.dataset.r}|${el.dataset.t}`);
    if (old) el.textContent = old.textContent;
  }
}
/**
 * The markup each kept map node was made from. The map code changes its nodes as it runs (culling, de-clutter,
 * docking, countdowns, a canvas's pixels), so a node is compared with the markup it came from, not with itself: a
 * node whose markup has not changed stays exactly as it is.
 */
const mapSrc = new WeakMap<Element, string>();
/** After a full build of the map: note what its layers and pins were made from. */
function noteMapSources() {
  const vp = app.querySelector('.seamap'), world = vp?.querySelector(':scope > .sea-world');
  if (!vp || !world) return;
  for (const c of vp.children) if (c !== world) mapSrc.set(c, c.outerHTML);
  for (const c of world.children) mapSrc.set(c, c.outerHTML);
}
/**
 * Bring a kept map layer's children in line with a fresh copy (`src`: each fresh child's markup, read before
 * anything touched it). Children whose markup is unchanged stay mounted; changed and new ones come from the fresh
 * copy; gone ones are removed. `pinned` (the world layer, in the viewport) is kept whatever its markup.
 */
function reconcileMap(parent: Element, fresh: Element, src: Map<Element, string>, pinned: Element | null, pinnedFresh: Element | null) {
  const pool = new Map<string, Element[]>();
  for (const c of parent.children) { if (c === pinned) continue; const h = mapSrc.get(c); if (h != null) (pool.get(h) ?? pool.set(h, []).get(h)!).push(c); }
  const next: Element[] = [];
  for (const f of [...fresh.children]) {
    if (f === pinnedFresh) { next.push(pinned!); continue; }
    const h = src.get(f) ?? f.outerHTML, hit = pool.get(h)?.shift();
    if (hit) next.push(hit); else { mapSrc.set(f, h); next.push(f); }
  }
  const keep = new Set(next);
  for (const c of [...parent.childNodes]) if (!(c instanceof Element) || !keep.has(c)) c.remove();
  next.forEach((el, i) => { const at = parent.children[i]; if (at !== el) parent.insertBefore(el, at ?? null); });
}
/**
 * Render over a live Trench Map without unmounting it. The parts round the map (HUD, sheet, dock) are matched node
 * by node and only changed ones replaced. Soft (`full` false): the fresh HTML has an empty world layer, and only the
 * selection is carried over. Full: the map's own layers and every pin in the world are reconciled (reconcileMap).
 */
function keepWorld(html: string, world: HTMLElement, full = false): boolean {
  const t = document.createElement('template');
  t.innerHTML = html;
  const fresh = t.content.querySelector<HTMLElement>('.sea-world');
  if (!fresh) return false;
  const vp = world.parentElement!, freshVp = fresh.parentElement!;
  // The markup each fresh map child was made from, read before it is tinted or marked below.
  const src = new Map<Element, string>();
  if (full) for (const c of [...freshVp.children, ...fresh.children]) src.set(c, c.outerHTML);
  tintWarmEmoji(t.content); // as render() does to the live tree, so identical nodes compare equal
  carryLabelMarks(world, fresh);
  const live: HTMLElement[] = [], next: HTMLElement[] = [];
  for (let n: HTMLElement | null = world; n && n !== app; n = n.parentElement) live.unshift(n);
  for (let n: HTMLElement | null = fresh; n; n = n.parentElement) next.unshift(n);
  if (live.length !== next.length || live.some((n, i) => n.tagName !== next[i].tagName)) return false;
  if (full) {
    reconcileMap(world, fresh, src, null, null);
    reconcileMap(vp, freshVp, src, world, fresh);
    vp.classList.toggle('storm', freshVp.classList.contains('storm'));
  } else {
    // Selection: the highlighted target, and the footprint marker of a picked spot of open seabed.
    world.querySelectorAll('.sea-obj.sel').forEach((el) => el.classList.remove('sel'));
    world.querySelectorAll('.sea-spot').forEach((el) => el.remove());
    for (const el of fresh.querySelectorAll<HTMLElement>('.sea-obj.sel')) for (const o of world.querySelectorAll<HTMLElement>('.sea-obj')) if (o.dataset.v === el.dataset.v) o.classList.add('sel');
    const spot = fresh.querySelector<HTMLElement>('.sea-spot'), spotHome = spot?.parentElement === fresh ? null : spot?.parentElement?.classList[0];
    if (spot) ((spotHome && world.querySelector(`.${spotHome}`)) || world).appendChild(spot);
  }
  live.forEach((keep, i) => {
    // The viewport's own children were reconciled above (full); soft, they are matched like the rest.
    if (full && i === live.length - 1) return;
    const parent = keep.parentElement!, src2 = next[i], srcParent: ParentNode = src2.parentNode!;
    const kids = [...srcParent.childNodes], at = kids.indexOf(src2), old = [...parent.childNodes], oldAt = old.indexOf(keep);
    // The HUD and panels around the map: patched node by node, so a resource count ticking never reloads its icon.
    morphRun(parent, old.slice(0, oldAt), kids.slice(0, at), keep);
    morphRun(parent, old.slice(oldAt + 1), kids.slice(at + 1), null);
    // The map viewport and the world carry classes and styles the map code sets itself (zoom, strategic view): leave them.
    if (i >= live.length - 2) return;
    for (const a of [...keep.attributes]) if (!src2.hasAttribute(a.name)) keep.removeAttribute(a.name);
    for (const a of [...src2.attributes]) if (keep.getAttribute(a.name) !== a.value) keep.setAttribute(a.name, a.value);
  });
  return true;
}
/** After the next render, bring this element into view (e.g. the panel a tap just opened further down a list). */
let scrollAfter: string | null = null;
/** False until the tutorial's completion has been announced (true from the start for a finished save). */
let tutDoneSeen = state.tutorial.done;
let pendingAct: { act: string; v: string; n: string; label: string } | null = null;
const pendingWas = new WeakMap<HTMLElement, string>();
/** Dress the pending action's button(s); called after every render, which rebuilds them. */
function markPending() {
  if (!pendingAct) return;
  for (const b of app.querySelectorAll<HTMLButtonElement>(`button[data-act="${pendingAct.act}"]`)) {
    if (b.disabled || pendingWas.has(b)) continue;
    // The tapped button shows the spinner; its siblings (×10 beside ×1, other targets) are only locked.
    const tapped = (b.dataset.v ?? '') === pendingAct.v && (b.dataset.n ?? '') === pendingAct.n;
    pendingWas.set(b, b.innerHTML);
    b.disabled = true; b.classList.add('is-pending');
    if (tapped) { b.setAttribute('aria-busy', 'true'); b.innerHTML = `<span class="btn-spin" aria-hidden="true"></span>${pendingAct.label}`; }
  }
}
function clearPending() {
  pendingAct = null;
  for (const b of app.querySelectorAll<HTMLButtonElement>('button.is-pending')) {
    const html = pendingWas.get(b);
    if (html !== undefined) b.innerHTML = html;
    pendingWas.delete(b); b.disabled = false; b.classList.remove('is-pending'); b.removeAttribute('aria-busy');
  }
}
sonarHost.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  // Any response but opening, closing or refocusing the drawer (or asking for Tether Support, whose button then
  // reads TETHER SUPPORT EN ROUTE) folds it away.
  if (!/^sonar(drawer|focus|ack|garrison)$/.test(el.dataset.act ?? '')) sonar.closeDrawer();
  void handleClick(ev);
});
// Mini-chat bar: a sideways swipe steps through Universe, Covenant and Private (and does not also open the chat).
let mcSwipe: { x: number; y: number } | null = null, swallowClick = false;
app.addEventListener('pointerdown', (ev) => { mcSwipe = (ev.target as HTMLElement).closest('[data-swipe="mchat"]') ? { x: ev.clientX, y: ev.clientY } : null; }, true);
app.addEventListener('pointerup', (ev) => {
  if (!mcSwipe) return;
  const dx = ev.clientX - mcSwipe.x, dy = ev.clientY - mcSwipe.y; mcSwipe = null;
  if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  const i = CHANNELS.indexOf(ui.chat.bar);
  ui.chat.bar = CHANNELS[(i + (dx < 0 ? 1 : CHANNELS.length - 1)) % CHANNELS.length];
  markSeen(ui.chat, ui.chat.bar, latestAt(ui.chat.bar));
  swallowClick = true; window.setTimeout(() => { swallowClick = false; }, 400);
  render();
}, true);
app.addEventListener('click', (ev) => { if (swallowClick) { swallowClick = false; ev.stopImmediatePropagation(); ev.preventDefault(); } }, true);
app.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  const label = el && !(el as HTMLButtonElement).disabled ? PENDING_LABEL[el.dataset.act!] : undefined;
  if (el?.classList.contains('is-pending')) return;
  if (!el || !label) { void handleClick(ev); return; }
  if (pendingAct) return; // one server action at a time
  const mine = pendingAct = { act: el.dataset.act!, v: el.dataset.v ?? '', n: el.dataset.n ?? '', label };
  markPending();
  // Fallback: no answer at all. Free the button and say so (the request's own timeout normally reports first).
  // A store's payment sheet stays up as long as the player needs it: only the server's own timeout applies there.
  const wait = mine.act === 'confirmbuy' && shop.providerId !== 'mock' ? STORE_SHEET_TIMEOUT_MS : PENDING_TIMEOUT_MS;
  const timer = window.setTimeout(() => { if (pendingAct === mine) { clearPending(); toast('Server unreachable', true); } }, wait);
  void handleClick(ev).finally(() => { clearTimeout(timer); if (pendingAct === mine) clearPending(); });
});
async function handleClick(ev: MouseEvent) {
  const target = ev.target as HTMLElement;
  const el = target.closest<HTMLElement>('[data-act]');
  if (!el || ((el as HTMLButtonElement).disabled && !el.classList.contains('is-pending'))) return;
  if (el.classList.contains('modal-back') && target.closest('[data-stop]')) return;
  let v = el.dataset.v ?? '';
  unlockAudio();
  const act = el.dataset.act!;
  // A soft underwater tap for real buttons (not the map's picks or a backdrop close).
  if (el.tagName === 'BUTTON' && act !== 'seltile') playTap();
  // Timer buttons: point at the live timer (its id may have been re-issued since the button was drawn).
  if (QUEUE_ACTS.has(act)) { const q = liveQueue(v); if (q) v = q.id; }
  if (ui.tab === 'map' && SOFT_MAP_ACTS.has(act)) softMap = true;
  switch (act) {
    case 'tab': if (v !== 'map') { ui.relocating = false; ui.terrPlace = null; } if (v === 'research') { openEngineering(); break; } if (v === 'barracks') { openFleet('drydock'); break; } ui.eng = null; ui.fleet = null; if (v === 'heroes') ui.heroDetail = false; ui.tab = v as Tab; if (v === 'base' || v === 'map') ui.place = v; ui.queuesOpen = false; ui.sheet = false; ui.mapPanel = null; forgetPaneScroll(); if (v === 'covenant') { void refreshBoard(); void loadCovenants().then(loadChat); } if (v === 'raids') void loadTargets(); break;
    case 'timescale': if (ui.dev) ui.timeScale = Number(v); break;
    case 'skip': if (DEV_TOOLS && ui.dev && !sync) { advance(state, state.now + Number(v) * 1000); toast('Advanced the clock by 1 hour'); } break;
    case 'lockedplot': if (!cityDragged && !paintedDragged()) toast(`Unlocks at Dome Tier ${v}: upgrade the Magma Core`); return;
    case 'selplot': {
      ui.interior = false;
      if (cityDragged || paintedDragged()) break;
      // A built Naval Academy opens Trench Engineering directly; its upgrade sheet is one tap away (▲ Archive).
      const st = state.plots[v], b = st?.building ?? PLOT_BY_ID[v]?.fixed;
      if (b && E.level(state, b) > 0) playBuilding(b);
      if (b === 'archive' && E.level(state, 'archive') > 0) { openEngineering(); break; }
      // The Submarine Drydock and Trench Medbay open their fleet overlays (▲ Upgrade in the overlay opens this sheet).
      if (b === 'barracks' && E.level(state, 'barracks') > 0) { openFleet('drydock'); break; }
      if (b === 'dome' && E.level(state, 'dome') > 0) { openFleet('medbay'); break; }
      ui.selectedPlot = v; ui.sheet = true; ui.queuesOpen = false; break;
    }
    case 'engbranch': if (ui.eng) ui.eng = { branch: v as BranchId, node: null }; break;
    case 'engnode': if (ui.eng) ui.eng = { branch: (el.dataset.b as BranchId | undefined) ?? (v ? RESEARCH_BY_ID[v]?.branch : undefined) ?? ui.eng.branch, node: v || null }; break;
    case 'engclose': ui.eng = null; break;
    case 'engarchive': ui.eng = null; ui.tab = 'base'; ui.selectedPlot = 'p_archive'; ui.sheet = true; centerCityOn = 'p_archive'; break;
    case 'selplotgo': ui.eng = null; ui.modal = null; ui.tab = 'base'; if (PLOT_BY_ID[v]) { ui.selectedPlot = v; ui.sheet = true; } centerCityOn = PLOT_BY_ID[v] ? v : null; break;
    case 'closesheet': ui.sheet = false; ui.interior = false; break;
    case 'interior': ui.interior = !ui.interior; break;
    case 'lazyretry': void loadLazy(v as 'store' | 'screens', true); break;
    case 'openfleet': openFleet(v === 'medbay' ? 'medbay' : 'drydock'); break;
    // A training bay opens the Drydock's training screen on its own troops.
    case 'openbay': openFleet('drydock'); if (ui.fleet && (TROOP_CLASSES as readonly string[]).includes(v)) ui.fleet = { ...ui.fleet, cls: v as TroopClass }; break;
    case 'openmedbay': openFleet('medbay'); break;
    case 'fleetclose': ui.fleet = null; break;
    // Drydock & Hull-Repair Bay (the badge, its per-batch Hydro-Accelerators and REPAIR ALL).
    case 'drydock': openFleet('medbay'); break;
    case 'resupply': ui.modal = { kind: 'resupply' }; break;
    case 'resupplyclaim': {
      // Lift the lid first so the player sees the crate open, then land the claim.
      if (!resupplyAnim.opening && document.querySelector('.rs-crate')) {
        resupplyAnim.opening = true; render();
        await new Promise((res) => setTimeout(res, lidMs()));
      }
      const r = await exec('resupplyclaim', v === 'veil'); resupplyAnim.opening = false; result(r, v === 'veil' ? 'Crate opened · Ghost Veil raised for 8 hours' : 'Crate opened · the 8-hour Ghost Veil is in your inventory'); if (r.ok) ui.modal = null; break; }
    case 'milestoneclaim': { const m = Cu.MILESTONES.find((x) => x.id === v); const r = await exec('milestoneclaim', v); if (r.ok && m) celebrate({ tag: 'COMPLETE', title: m.name, grants: m.reward }); else result(r); break; }
    case 'hullaccel': result(await exec('hullaccel', v), '⏩ Refit sped up'); break;
    case 'repairall': { const before = Dd.repairAllMinutes(state); const r = await exec('repairall'); result(r, Dd.repairAllMinutes(state) ? `⏩ ${before - Dd.repairAllMinutes(state)} min of Hydro-Accelerators spent: more time remains` : '🛠 Everything in the Hull-Repair Bay is back in service'); break; }
    case 'fleetcls': if (ui.fleet) ui.fleet = { ...ui.fleet, cls: v as TroopClass }; break;
    case 'fleetupgrade': ui.fleet = null; ui.tab = 'base'; if (PLOT_BY_ID[v]) { ui.selectedPlot = v; ui.sheet = true; centerCityOn = v; } break;
    case 'repair': { const n = repairCount(state, ui.repairN); result(await exec('repair', A.repairBatch(state.wounded, n)), `✚ Repairing ${n} subs`); break; }
    case 'instantrepair': { const n = repairCount(state, ui.repairN); result(await exec('instantrepair', A.repairBatch(state.wounded, n)), `✚ ${n} subs back in service`); break; }
    case 'reports': ui.modal = { kind: 'mail', tab: 'battle' }; break;
    case 'mail': ui.modal = { kind: 'mail', tab: (v || 'system') as import('./ui/mail').MailTab }; break;
    case 'mailtab': if (ui.modal?.kind === 'mail') ui.modal.tab = v as import('./ui/mail').MailTab; break;
    case 'mailall': {
      const g: Grant[] = [];
      for (const m of pendingMail(state)) if ((await exec('claimmail', m.id)).ok) g.push(...m.grants);
      await exec('reportsread');
      if (g.length) celebrate({ title: 'Mail', grants: g, chest: 'crate_open' }); else toast('All mail read');
      break;
    }
    case 'sharereport': {
      const r = state.reports?.find((x) => x.id === v);
      if (!r || !state.covenant?.id) break;
      const text = reportToken(r);
      if (!ui.net) ui.chat.sent.pact = [...ui.chat.sent.pact, { id: `me${Date.now()}`, senderId: 'you', name: state.commander, tag: C.membership(state)?.tag ?? '', text, at: state.now, you: true }].slice(-30);
      else { const res = await net<{ messages: ChatMsg[] }>('ad_chat_send', { channel: 'pact', text }); if (res) ui.chat.feeds.pact = res.messages; }
      toast('Report shared to Covenant chat');
      break;
    }
    case 'reportview': ui.modal = { kind: 'reportview', id: v }; void exec('reportsread'); break;
    case 'marchhero': {
      const i = ui.marchHeroes.indexOf(v);
      if (i >= 0) ui.marchHeroes.splice(i, 1); else if (ui.marchHeroes.length < 3) ui.marchHeroes.push(v); else toast('A fleet sails with up to 3 heroes', true);
      break;
    }
    case 'locatenode': ui.mapPanel = null; ui.selectedTile = `node:${v}`; withSea((M) => M.locateNode(state, v)); break;
    case 'locatemonster': ui.mapPanel = null; ui.selectedTile = `monster:${v}`; withSea((M) => { ui.selectedTile = M.locateMonster(state, v) ?? `monster:${v}`; }); break;
    case 'recall': result(await exec('recall', v), '⟲ Fleet recalled'); break;
    case 'gather': { if (truceAsk('gather', v, attackTag('gather', v))) break; const node = nodeById(state, v), rivalHeld = node && occupantAt(state, node)?.side === 'rival';
      const r = await exec('gather', v, ...fleetArgs()); result(r, rivalHeld ? '⚔ Contest launched: your squad fights for the pocket on arrival' : '⛏ Dredging squad sent'); if (r.ok) playUi('launch'); if (r.ok) { ui.marchHeroes = []; ui.selectedTile = null; } break; }
    case 'herogrid': ui.heroDetail = false; break;
    case 'gearunequip': result(await exec('gearunequip', v, el.dataset.slot), 'Moved to the Armory'); break;
    case 'gearequip': { const r = await exec('gearequip', v, el.dataset.item); result(r, 'Equipped'); if (r.ok) ui.modal = null; break; }
    // ---- Sub-Level Push ----
    case 'xpanel': xpUi().panel = v as ExpPanel; forgetPaneScroll(); break;
    case 'xchapter': { const x = xpUi(); x.chapter = Number(v); x.sel = null; break; }
    case 'xsel': xpUi().sel = Number(v); break;
    case 'xsquad': ui.modal = { kind: 'xsquad', draft: [...X.formation(state)], pick: null, g: xpUi().sel ?? X.exp(state).stage + 1 }; break;
    case 'xqslot': {
      const m = ui.modal; if (m?.kind !== 'xsquad') break;
      const i = Number(v);
      if (m.pick === i && m.draft[i]) { m.draft[i] = ''; m.pick = null; } else m.pick = i;
      break;
    }
    case 'xqhero': {
      const m = ui.modal; if (m?.kind !== 'xsquad') break;
      const at = m.draft.indexOf(v);
      if (at >= 0 && (m.pick === null || m.pick === at)) { m.draft[at] = ''; m.pick = null; break; }
      const to = m.pick ?? m.draft.indexOf('');
      if (to < 0) { toast('The squad is full: tap a slot, then a hero to swap', true); break; }
      if (at >= 0) m.draft[at] = m.draft[to];
      m.draft[to] = v; m.pick = null;
      break;
    }
    case 'xqauto': if (ui.modal?.kind === 'xsquad') { ui.modal.draft = X.autoFormation(state); ui.modal.pick = null; } break;
    // QUICK DEPLOY: the five strongest heroes, tanks in the two frontline slots, in one tap.
    case 'xqdeploy': { const r = await exec('xformation', X.autoFormation(state)); result(r, `Quick Deploy: squad power ${fmtNum(X.squadPower(state))}`); break; }
    case 'xqclear': if (ui.modal?.kind === 'xsquad') { ui.modal.draft = ['', '', '', '', '']; ui.modal.pick = 0; } break;
    case 'xqsave': {
      if (ui.modal?.kind !== 'xsquad') break;
      const tg = ui.modal.target ?? 'exp';
      const r = tg === 'exp' ? await exec('xformation', ui.modal.draft) : tg === 'dive' ? await exec('odivesquad', ui.modal.draft) : tg === 'escort' ? await exec('ofrescort', ui.modal.draft) : await exec('ocruciblesquad', tg, ui.modal.draft);
      if (r.ok) { ui.modal = null; toast('Squad saved'); } else toast(r.reason ?? 'Not saved', true);
      break;
    }
    case 'xfight': await openExp(Number(v)); return;
    case 'xquick': {
      const g = Number(v), st = stageDef(g);
      const r = await exec('xfight', g, 'quick');
      if (!r.ok) { toast(r.reason ?? 'Not possible', true); break; }
      if (r.won) { celebrate({ tag: 'COMPLETE', title: st.kind === 'normal' ? `${st.label} Secured` : 'Stratum Breached', grants: r.name === 'first' ? st.firstClear : [], note: r.name === 'first' ? '' : 'Already cleared: replays give no rewards.' }); if (r.name === 'first') xpUi().sel = null; }
      else toast(`Quick Battle lost at ${st.label}. Retries are free.`, true);
      break;
    }
    case 'xclaim': {
      const grants = X.salvageGrants(X.salvage(state).loot);
      const r = await exec('xclaim');
      if (r.ok) celebrate({ title: 'Salvage', grants, chest: 'crate_open' });
      break;
    }
    case 'xfast': {
      const grants = X.fastSalvageGrants(state);
      const r = await exec('xfast');
      if (r.ok) celebrate({ title: 'Fast Salvage', grants, chest: 'crate_open' }); else toast(r.reason ?? 'Not possible', true);
      break;
    }
    case 'xmile': {
      const g = Number(v), track = el.dataset.track === 'pass' ? 'pass' : 'free';
      const r = await exec('xmile', g, track);
      if (r.ok) celebrate({ tag: 'COMPLETE', title: `Depth ${stageDef(g).label}`, grants: track === 'pass' ? milestone(g).pass : milestone(g).free }); else toast(r.reason ?? 'Not possible', true);
      break;
    }
    case 'xskill': result(await exec('xskill', v), 'Sortie Skill trained'); break;
    case 'xforge': { const lvl = forgeLevel(X.exp(state).stage); result(await exec('xforge', v), `Forged a +${lvl} piece into the Armory`); break; }
    // ---- Trench Ops ----
    case 'crew': ui.modal = { kind: 'crew' }; break;
    case 'crewtrain': result(await exec('crewtrain', v), 'Specialist trained'); break;
    case 'crewdemote': result(await exec('crewdemote', v), 'Reassigned to general work'); break;
    case 'crewsend': result(await exec('crewsend', v), 'Crew dispatched'); break;
    case 'crewclaim': { const r = await exec('crewclaim', v); const run = r.run as { castaways?: number } | undefined; result(r, run?.castaways ? `Handled · ${run.castaways} castaways joined the crew` : 'Crisis handled'); break; }
    case 'crewreactor': { const e = state.crew?.events.find((x) => x.id === v); if (e) openReactorFix(e.id, e.seed, reactorGridLevel(e), { state: () => state, exec, toast: (m, bad) => toast(m, bad), onClose: () => render() }); break; }
    case 'bcclaim': { const r = await exec('bcclaim', Number(v)); if (r.ok) celebrate({ title: 'Black Current', grants: (r.run as { grants: Grant[] }).grants }); else result(r); break; }
    case 'bcclaimall': { const all: Grant[] = []; for (let i = 0; i < 4; i++) { const r = await exec('bcclaim', i); if (r.ok) all.push(...(r.run as { grants: Grant[] }).grants); } if (all.length) celebrate({ title: 'Black Current', grants: all }); break; }
    case 'wrathfly': void openWrathSortie(v as 'striker' | 'warden', { state: () => state, exec, toast: (m, bad) => toast(m, bad), onClose: () => render() }); break;
    case 'mgopen': openMinigame(v as MgGame, { state: () => state, exec, toast: (m, bad) => toast(m, bad), onClose: () => render(), ...(gameServer ? { board: (id: string) => net<{ rows: BoardRow[]; you: BoardRow | null }>('ad_leaderboard', { board: id }) } : {}) }); break;
    case 'xmode': {
      // The Pressure Rig lives under the Commander (POWER badge) now.
      if (v === 'rig') { ui.tab = 'commander'; ui.cmdTab = 'rig'; xpUi().mode = 'hub'; forgetPaneScroll(); break; }
      xpUi().mode = v as OpsMode; forgetPaneScroll();
      if (v === 'crucible') { void exec('ocruciblepay'); void loadCrucibleTargets(); }
      if (v === 'trial') void loadTrialBoard();
      if (v === 'freighter') void loadFreighterTargets();
      if (v === 'directive') void loadDirectiveBoard();
      if (v === 'vault' && vtUi().tab === 'visit') void loadVaultRoster();
      break;
    }
    case 'gosys': {
      ui.modal = null; forgetPaneScroll();
      // The storm defense lives in the Events tab now.
      if (v === 'surge') { ui.tab = 'events'; ui.eventTab = 'storm'; void loadSurge(); break; }
      ui.tab = 'sublevel'; xpUi().mode = v as OpsMode;
      break;
    }
    // ---- Sunken Freighter Escort ----
    case 'ofrtab': frUi().tab = v as FreighterTab; forgetPaneScroll(); if (v === 'lane') void loadFreighterTargets(); break;
    case 'ofredit': ui.modal = { kind: 'xsquad', draft: [...Fr.escortSquad(state)], pick: null, g: X.exp(state).stage + 1, target: 'escort' }; break;
    case 'ofrsub': await exec('ofrsub', v); break;
    case 'ofrupgrade': {
      const r = await exec('ofrupgrade', v);
      if (!r.ok) { toast(r.reason ?? 'Not possible', true); break; }
      const [tier, rose] = (r.name ?? '0:0').split(':').map(Number);
      toast(rose ? `Manifest upgraded: ${Fr.CARGO_TIERS[tier as Fr.CargoTier].name}!` : 'The manifest held: roll again for a better one');
      break;
    }
    case 'ofrlaunch': result(await exec('ofrlaunch'), 'Freighter launched: it reaches port in 4 hours'); break;
    case 'ofrbackup': {
      if (gameServer && state.pact?.id) {
        const res = await net<{ result: { ok: boolean; reason?: string; name?: string } }>('ad_freighter_backup', { fid: v });
        if (!res) { toast('The game server did not answer', true); break; }
        if (res.result.ok) toast(`${res.result.name} is guarding your freighter`); else toast(res.result.reason ?? 'No backup available', true);
        break;
      }
      result(await exec('ofrbackup', v), 'A Covenant teammate is guarding your freighter');
      break;
    }
    case 'ofrradar': { const r = await exec('ofrradar'); if (!r.ok) toast(r.reason ?? 'Recharging', true); else void loadFreighterTargets(); break; }
    case 'ofrraid': await openAmbush(Number(v)); return;
    // ---- 5-Day Trench Directive ----
    case 'dirtab': drUi().tab = v as DirectiveUi['tab']; forgetPaneScroll(); if (v !== 'today') void loadDirectiveBoard(); break;
    case 'dirpod': { const ph = Dr.phaseOf(Math.floor(state.now / 86_400_000)), g = Dr.podReward(ph, Number(v)); const r = await exec('dirpod', Number(v)); if (r.ok) celebrate({ title: 'Directive Supply Pod', grants: g, chest: 'crate_open' }); else toast(r.reason ?? 'Not yet', true); break; }
    // ---- Dome Observation Vault ----
    case 'vaulttab': { const vu = vtUi(); vu.tab = v as VaultUi['tab']; vu.view = null; vu.pad = null; forgetPaneScroll(); if (v === 'visit') void loadVaultRoster(); break; }
    case 'vaultpad': { const vu = vtUi(), i = Number(v); vu.pad = vu.pad === i ? null : i; break; }
    case 'vaultplace': { const [pad, id] = v.split('|'); const r = await exec('vaultplace', Number(pad), id ?? ''); if (r.ok) { vtUi().pad = null; toast(id ? `${Vt.ITEM_BY_ID[id]?.name ?? 'Piece'} mounted` : 'Pad cleared'); } else toast(r.reason ?? 'Not possible', true); break; }
    case 'vaultbuy': result(await exec('vaultbuy', v), `${Vt.ITEM_BY_ID[v]?.name ?? 'Piece'} added to your Vault`); break;
    case 'vaultexpand': result(await exec('vaultexpand', v), 'A new sector of the cavern is open'); break;
    case 'vaultvisit': { const [id, name, power] = v.split('|'); await openVault(id, name ?? 'Commander', Number(power) || 0); break; }
    case 'vaultback': vtUi().view = null; forgetPaneScroll(); break;
    case 'vaultpulse': {
      const vu = vtUi();
      if (gameServer) {
        const res = await net<Res>('ad_vault_pulse', { target: v });
        if (!res?.result) break;
        if (!res.result.ok) { toast(res.result.reason ?? 'Not possible', true); break; }
      } else { const r = await exec('vaultpulse', v); if (!r.ok) { toast(r.reason ?? 'Not possible', true); break; } }
      if (vu.view?.id === v) vu.view.pinged = true;
      toast(`Sonar Pulse sent: you both receive ${Object.entries(Vt.PULSE_GIFT).map(([k, n]) => `${fmtNum(n ?? 0)} ${RESOURCES[k as ResourceId].short}`).join(' and ')}`);
      break;
    }
    // ---- Commander Pressure Rig ----
    case 'rigsel': rgUi().sel = v as RigSlot; break;
    case 'isosel': { const id = Number(v); rgUi().iso = rgUi().iso === id ? null : id; break; }
    case 'rigup': { const r = await exec('rigup', v); if (r.ok) toast(r.name === 'fab' ? 'Piece fabricated' : r.name === 'mark' ? 'New classification reached!' : 'Piece upgraded'); else toast(r.reason ?? 'Not possible', true); break; }
    case 'isoforge': { const r = await exec('isoforge', v); if (r.ok) { rgUi().iso = Number(r.name); toast('Isotope forged: tap an open socket to slot it'); } else toast(r.reason ?? 'Not possible', true); break; }
    case 'isorefine': { const r = await exec('isorefine', Number(v)); if (r.ok) toast(`Refined to level ${r.name}`); else toast(r.reason ?? 'Not possible', true); break; }
    case 'isosock': { const [slot, idx, id] = v.split('|'); const r = await exec('isosock', slot, Number(idx), id === '' ? null : Number(id)); if (r.ok) rgUi().iso = null; else toast(r.reason ?? 'Not possible', true); break; }
    // ---- Symbionts & Recon Probes ----
    case 'symbond': result(await exec('symbond', v), `${Pb.SYMBIONTS[v as SymbiontId]?.name ?? 'Companion'} bonded`); break;
    case 'symfeed': { const [id, n] = v.split('|'); const r = await exec('symfeed', id, Number(n)); if (r.ok) toast(`Level ${r.name}`); else toast(r.reason ?? 'Not possible', true); break; }
    case 'symmutate': { const r = await exec('symmutate', v); if (r.ok) toast(`Mutation tier ${r.name}!`); else toast(r.reason ?? 'Not possible', true); break; }
    case 'symlink': result(await exec('symlink', v, Pb.probes(state).link), 'Companion linked'); break;
    case 'symto': await exec('symlink', Pb.probes(state).linked ?? '', v); break;
    case 'sympulse': result(await exec('sympulse'), 'Tactical Field Pulse: +50% for 2 hours'); break;
    // ---- Abyssal Pressure Storm defense ----
    case 'stormsched': ui.modal = { kind: 'sheet', key: 'stormsched' }; break;
    case 'stormhelp': ui.modal = { kind: 'sheet', key: 'stormhelp' }; void loadSurge(); break;
    case 'calendar': ui.modal = { kind: 'sheet', key: 'calendar' }; break;
    case 'gokraken': {
      if (!state.covenant?.id) { toast('Join a Covenant to hunt the Kraken', true); ui.tab = 'covenant'; break; }
      ui.tab = 'covenant'; ui.covTop = 'mine'; ui.covTab = 'territory'; forgetPaneScroll(); break;
    }
    case 'thermal': ui.modal = { kind: 'sheet', key: 'thermal' }; break;
    case 'contacts': ui.modal = { kind: 'sheet', key: 'contacts' }; break;
    case 'surgestart': {
      const at = Number(v);
      const done = (startAt: number) => { ui.modal = null; toast(startAt > state.now + 60_000 ? `Storm defense locked in: starts in ${fmtTime((startAt - state.now) / 1000)}` : 'The storm waves are coming!'); };
      if (gameServer && state.pact?.id) {
        const res = await net<{ result: { ok: boolean; reason?: string } }>('ad_surge_start', { at });
        if (res?.result.ok) { done(at); void loadSurge(); }
        break;
      }
      const r = await exec('surgestart', at);
      if (r.ok) done(Number(r.name)); else toast(r.reason ?? 'Not possible', true);
      break;
    }
    case 'surgehelp': {
      const [who, sub] = v.split('|');
      if (gameServer && state.pact?.id) {
        const res = await net<{ result: { ok: boolean; reason?: string; name?: string } }>('ad_surge_help', { target: who, sub });
        if (res) { if (res.result.ok) toast(`Your ${sub === 'rally' ? 'Rally' : 'Sentinel'} Submarine is guarding ${res.result.name}`); else toast(res.result.reason ?? 'Not possible', true); void loadSurge(); }
        break;
      }
      const r = await exec('surgehelp', who, sub);
      if (r.ok) toast(`Your ${sub === 'rally' ? 'Rally' : 'Sentinel'} Submarine is guarding ${r.name}`); else toast(r.reason ?? 'Not possible', true);
      break;
    }
    case 'surgemilestone': { const k = v === 'c' ? 'c' : 'p', t0 = Number(el.dataset.i), g = Su.milestoneReward(k, t0); const r = await exec('surgemilestone', k, t0); if (r.ok) celebrate({ tag: 'COMPLETE', title: k === 'c' ? 'Covenant Milestone' : 'Storm Milestone', grants: g }); else toast(r.reason ?? 'Not yet', true); break; }
    case 'surgeclaimall': { const probe = structuredClone(state); const g = Su.claimAll(probe); const r = await exec('surgeclaimall'); if (r.ok && g.ok) celebrate({ tag: 'COMPLETE', title: 'Storm Milestones', grants: g.grants }); else toast(r.reason ?? 'Nothing to claim yet', true); break; }
    case 'ofrrevenge': await openRevenge(v); return;
    case 'gocrucible': ui.modal = null; ui.tab = 'sublevel'; xpUi().mode = 'crucible'; void exec('ocruciblepay'); void loadCrucibleTargets(); forgetPaneScroll(); break;
    case 'ocrucibletab': opsUi().crucibleTab = v as 'battle'; break;
    case 'odivetab': opsUi().diveTab = v as 'run'; break;
    case 'otrialtab': opsUi().trialTab = v as 'fight'; if (v !== 'fight') void loadTrialBoard(); break;
    case 'osquad': {
      const target = v as SquadTarget;
      const draft = target === 'attack' ? Ar.attackSquad(state) : target === 'defense' ? Ar.defenseSquad(state) : Dv.dive(state)?.squad ?? X.formation(state);
      ui.modal = { kind: 'xsquad', draft: [...draft], pick: null, g: X.exp(state).stage + 1, target };
      break;
    }
    case 'ocruciblerefresh': { const r = await exec('ocruciblerefresh'); if (!r.ok) toast(r.reason ?? 'Recharging', true); else void loadCrucibleTargets(); break; }
    case 'ocruciblepass': result(await exec('ocruciblepass'), '+1 Crucible battle today'); break;
    case 'ocrucibleshop': { const it = Ar.CRUCIBLE_SHOP.find((x) => x.id === v); const r = await exec('ocrucibleshop', v); if (r.ok && it) celebrate({ title: 'Crucible Shop', grants: it.grants }); else result(r); break; }
    case 'ocruciblefight': await openCrucible(Number(v)); return;
    case 'ocruciblequick': { const r = await exec('ocruciblesquad', 'attack', X.autoFormation(state)); result(r, `Quick Deploy: your five strongest heroes attack`); break; }
    case 'odivestart': result(await exec('odive'), 'The dive begins'); break;
    case 'odivego': {
      const run = Dv.dive(state), node = run && Dv.nodesOf(run).find((n) => n.id === v);
      if (!node) break;
      if (node.kind === 'vent' || node.kind === 'blackbox') { result(await exec('odivenode', v)); break; }
      await openDive(v); return;
    }
    case 'odiverelic': result(await exec('odiverelic', v), `Relic taken: ${Dv.RELIC_BY_ID[v]?.name ?? ''}`); break;
    case 'odivevent': result(await exec('odivevent', v, el.dataset.hero ?? ''), v === 'heal' ? 'The squad mends at the vent' : 'A fallen hero rejoins the dive'); break;
    case 'odivebox': {
      const r = await exec('odivebox', v);
      if (!r.ok) { toast(r.reason ?? 'Not possible', true); break; }
      toast(r.name === 'hurt' ? 'The vault was rigged: −15% hull to the squad' : r.name?.startsWith('pearls') ? '+8 Abyssal Pearls stripped from the hull' : `The vault held ${Dv.RELIC_BY_ID[r.name ?? '']?.name ?? 'a relic'}!`, r.name === 'hurt');
      break;
    }
    case 'odiveabandon': if (confirm('Abandon this dive? Relics and progress are lost; a new dive can start at once.')) result(await exec('odiveabandon'), 'Dive abandoned'); break;
    case 'odiveshop': { const it = Dv.DIVE_SHOP.find((x) => x.id === v); const r = await exec('odiveshop', v); if (r.ok && it) celebrate({ title: 'Depths Shop', grants: it.grants }); else result(r); break; }
    case 'osonar': {
      const i = Number(v), r = await exec('osonar', i);
      if (!r.ok) { toast(r.reason ?? 'Not possible', true); break; }
      opsUi().ping = i;
      const [cell] = (r.name ?? '').split(':');
      if (cell === 'mine') { shake(); toast('A mine! The blast cost an extra Sonar Charge', true); }
      else if (cell === 'beacon') celebrate({ tag: 'COMPLETE', title: 'Master Beacon Found', grants: So.BEACON_LOOT(So.sonar(state).depth) });
      else if (cell === 'cache') toast('A buried cache! Lift it with a Deep-Claw');
      break;
    }
    case 'oclaw': { const i = Number(v), grants = So.cacheLoot(So.sonar(state).depth, i); const r = await exec('oclaw', i); if (r.ok) celebrate({ title: So.CACHE_NAMES[i % 4], grants, chest: 'crate_open' }); else result(r); break; }
    case 'odescend': result(await exec('odescend'), `Descending to Sonar Depth ${So.sonar(state).depth + 1}`); break;
    case 'otrialfight': await openTrial(); return;
    case 'oblitz': { const r = await exec('oblitz'); if (r.ok) { toast(`Quick Blitz: ${fmtNum(Number(r.name))} damage filed`); void loadTrialBoard(); } else result(r); break; }
    case 'citrelay': { const r = await exec('citrelay', Number(v)); if (r.ok) toast(r.won ? 'Relay Tower taken!' : 'The tower held. Regroup and storm it again.', !r.won); else result(r); break; }
    case 'citdecree': result(await exec('citdecree', v), 'Decree issued to the whole trench'); break;
    case 'cittitle': { const who = el.dataset.who ?? 'player'; result(await exec('cittitle', v, who), 'Title appointed'); break; }
    case 'citspoils': result(await exec('citspoils', v), 'Citadel Spoils Chest awarded'); break;
    case 'covjoin': result(await exec('covjoin', v), `Welcome to the Covenant!`); break;
    case 'covfound': { const r = await exec('covfound', ui.forms.covName, ui.forms.covTag); result(r, 'Covenant founded!'); if (r.ok) { ui.forms.covName = ''; ui.forms.covTag = ''; } break; }
    case 'covleave': if (v !== 'confirm') { ui.covTab = 'settings'; ui.covLeaveAsk = '-'; break; } result(await exec('covleave'), 'You left the Covenant'); ui.covLeaveAsk = null; ui.covTab = 'home'; break;
    case 'covtab': ui.covTab = v as CovTab; ui.rallyJoin = null; ui.covMember = null; ui.covDraft = null; forgetPaneScroll(); if (v === 'reports') void loadCovReports(); if (v === 'rallies') void loadRallies(); break;
    case 'covdoc': ui.covDoctrine = v as DoctrineId; document.querySelector('.toast')?.remove(); break;
    case 'assistall': {
      // A real Covenant: the server's help board shaves real members' timers.
      if (gameServer && realHelp(state)) {
        const res = await net<{ result: { ok: boolean; reason?: string; helped?: number; shavedMs?: number }; requests: HelpView[]; state?: unknown }>('ad_help_all');
        if (!res) break;
        setHelpBoard({ requests: res.requests, assistsLeft: helpBoard().assistsLeft - (res.result.helped ?? 0) });
        if (res.result.ok) toast(`🤝 Helped ${res.result.helped} member${res.result.helped === 1 ? '' : 's'} · ${fmtTime((res.result.shavedMs ?? 0) / 1000)} shaved · +${(res.result.helped ?? 0) * 3} Honor`); else toast(res.result.reason ?? 'Nothing to help', true);
        break;
      }
      const r = await exec('assistall');
      if (!r.ok) toast(r.reason ?? 'Nothing to assist', true);
      else { const [n, sec] = (r.name ?? '0:0').split(':').map(Number); toast(`🤝 Assisted ${n} member${n === 1 ? '' : 's'} · ${fmtTime(sec)} shaved · +${n * 3} Honor`); }
      break;
    }
    case 'donate': { const name = DOCTRINE_BY_ID[v as keyof typeof DOCTRINE_BY_ID]?.name; result(await exec('donate', v, el.dataset.p), `Donated to ${name ?? 'Covenant research'}`); break; }
    // Covenant territory (ui/territory.ts, core/territory.ts).
    case 'terrplace':
      ui.terrPlace = (v || null) as UiState['terrPlace'];
      if (ui.terrPlace) { ui.relocating = false; ui.selectedTile = null; ui.mapPanel = null; ui.tab = 'map'; toast('Tap the seabed to pick the spot'); }
      else if (ui.selectedTile?.startsWith('spot:')) ui.selectedTile = null;
      break;
    case 'tbuild': { const r = await exec('tbuild', v, Number(el.dataset.x), Number(el.dataset.y)); result(r, v === 'bastion' ? '🏰 Abyssal Bastion raised' : v === 'pylon' ? '📡 Sonar Pylon placed' : '🎣 Leviathan Lure placed'); if (r.ok) { ui.terrPlace = null; ui.selectedTile = null; } break; }
    case 'tdismantle': { const r = await exec('tdismantle', v); result(r, 'Structure dismantled'); if (r.ok) ui.selectedTile = null; break; }
    case 'tcontrib': result(await exec('tcontrib', v), 'Added to the Covenant reserves'); break;
    case 'accord': if (ui.net && state.pact?.id) { await covAction('ad_pact_order', { op: 'accord', tag: v, accord: el.dataset.p }, 'Accord set'); break; } result(await exec('accord', v, el.dataset.p), 'Accord set'); break;
    case 'pindrop': { const r = await exec('pindrop', v, Number(el.dataset.x), Number(el.dataset.y), ui.forms.pinLabel); result(r, '📍 Tactical Pin dropped'); if (r.ok) { ui.forms.pinLabel = ''; ui.terrPlace = null; ui.selectedTile = null; } break; }
    case 'pinclear': { const r = await exec('pinclear', v); result(r, 'Pin removed'); if (r.ok && ui.selectedTile === `pin:${v}`) ui.selectedTile = null; break; }
    case 'lurefeed': result(await exec('lurefeed', Number(v)), 'Bio-Cores fed to the Leviathan Lure'); break;
    case 'huntstart': result(await exec('huntstart'), '🐋 ABYSSAL HUNT: the Trench Behemoth has surfaced'); break;
    case 'behemoth': { const r = await exec('behemoth', ...fleetArgs()); result(r, '📯 Behemoth rally mustering'); if (r.ok) ui.marchHeroes = []; break; }
    case 'cvcclaim': { const m = Wr.CVC_MILES[Number(v)]; const r = await exec('cvcclaim', Number(v)); if (r.ok && m) celebrate({ tag: 'SHOWDOWN', title: `${fmtNum(m.pts)} points`, grants: m.reward }); else result(r); break; }
    case 'cvcclaimall': { const g: Grant[] = []; const mine = Wr.cvcMine(state); for (let i = 0; i < Wr.CVC_MILES.length; i++) if (mine >= Wr.CVC_MILES[i].pts && !Wr.wars(state).cvc.got.includes(i) && (await exec('cvcclaim', i)).ok) g.push(...Wr.CVC_MILES[i].reward); if (g.length) celebrate({ tag: 'SHOWDOWN', title: 'Covenant Showdown', grants: g }); break; }
    case 'svsclaim': { const k = v === 's' ? 's' : 'd', i = Number(el.dataset.i), g = (k === 'd' ? Wr.SVS_DAY_REWARD : Wr.SVS_SERVER_REWARD)[i]; const r = await exec('svsclaim', k, i); if (r.ok && g) celebrate({ tag: 'TRENCH WAR', title: k === 'd' ? 'Daily chest' : 'Server chest', grants: g }); else result(r); break; }
    case 'svsclaimall': { const g: Grant[] = []; for (const k of ['d', 's'] as const) for (let i = 0; i < 3; i++) if ((await exec('svsclaim', k, i)).ok) g.push(...(k === 'd' ? Wr.SVS_DAY_REWARD : Wr.SVS_SERVER_REWARD)[i]); if (g.length) celebrate({ tag: 'TRENCH WAR', title: 'Trench vs Trench', grants: g }); break; }
    case 'gocovflags': ui.tab = 'covenant'; ui.covTop = 'mine'; ui.covTab = 'charter'; ui.covPage = 'flags'; forgetPaneScroll(); break;
    case 'tburn': { const r = await exec('tburn', v, ...fleetArgs()); result(r, '🔥 Fleet sails to burn the beacon'); if (r.ok) { ui.marchHeroes = []; ui.selectedTile = null; } break; }
    case 'trepair': result(await exec('trepair', v), 'Sonar Pylon repaired'); break;
    case 'rallyhostile': { const r = await exec('rallyhostile', v, ...fleetArgs()); result(r, '📯 Rally mustering: members have 5 minutes to join'); if (r.ok) { ui.marchHeroes = []; ui.selectedTile = null; } break; }
    case 'qmbuy': { const it = QM_ITEMS.find((x) => x.id === v); const r = await exec('qmbuy', v); if (r.ok && it) celebrate({ title: 'Covenant Shop', grants: [it.grant] }); else result(r); break; }
    case 'rallypick': ui.rallyJoin = v || null; break;
    case 'picketsend': {
      // A real Covenant only: station a share of every sub class in port in a fellow member's dome.
      if (!gameServer) break;
      const p = Math.max(1, Math.min(100, Number(el.dataset.p) || 10)), squad = { ironclad: 0, rifleman: 0, sapper: 0, rally: 0 };
      for (const c of TROOP_CLASSES) squad[c] = Math.floor((state.troops[c] ?? 0) * p / 100);
      if (!squadSize(squad)) { toast('No subs in port to send', true); break; }
      const res = await net<{ result: { ok: boolean; reason?: string; sent?: number; at?: number; name?: string } }>('ad_picket_send', { to: v, squad });
      if (res) {
        const r = res.result;
        if (r.ok) toast(`🛡 ${(r.sent ?? squadSize(squad)).toLocaleString('en-US')} subs sailing to ${r.name ?? 'their dome'}${r.at ? ` · arrive in ${fmtTime(Math.max(0, r.at - state.now) / 1000)}` : ''}`);
        else toast(r.reason ?? 'Could not send', true);
      } else void net('ad_load'); // the server refused unexpectedly: fetch the true save so the screen matches it
      break;
    }
    case 'picketend': {
      if (!gameServer) break;
      const [k, id] = v.split(':');
      const res = await net<{ result: { ok: boolean; reason?: string; returned?: number } }>('ad_picket_end', k === 'to' ? { to: id } : { from: id });
      if (res) { if (res.result.ok) toast(k === 'to' ? `🛡 Picket recalled: ${(res.result.returned ?? 0).toLocaleString('en-US')} subs back in port` : '🛡 Picket sent home'); else toast(res.result.reason ?? 'Not possible', true); }
      break;
    }
    case 'rallyjoin': {
      // A real Covenant's rally: joined through the server's rally board with your own fleet.
      if (gameServer && realHelp(state)) {
        const [sq, heroes] = fleetArgs();
        const res = await net<{ result: { ok: boolean; reason?: string }; state?: unknown }>('ad_rally_join', { id: v, squad: sq, heroes });
        if (!res) break;
        if (res.result.ok) { toast('📯 Joined the rally'); ui.rallyJoin = null; ui.marchHeroes = []; } else toast(res.result.reason ?? 'Could not join', true);
        void loadRallies(); break;
      }
      const r = await exec('rallyjoin', v, ...fleetArgs()); result(r, '📯 Joined the rally'); if (r.ok) { ui.rallyJoin = null; ui.marchHeroes = []; } break; }
    case 'rallycancel': result(await exec('rallycancel', v), 'Rally called off'); break;
    case 'startrally': ui.tab = 'map'; ui.mapPanel = 'hunts'; ui.selectedTile = null; break;
    case 'queues': ui.queuesOpen = !ui.queuesOpen; break;
    case 'motd': ui.motdOpen = !ui.motdOpen; break;
    case 'mappanel': ui.mapPanel = v === 'hunts' || v === 'gather' || v === 'search' ? v : null; if (v) ui.selectedTile = null; break;
    // Sonar Search (the magnifier on the Trench Map): open the drawer; pick a tab, a kind, a level; search.
    case 'search': ui.mapPanel = ui.mapPanel === 'search' ? null : 'search'; ui.selectedTile = null; ui.search = tidyQuery(state, { ...(ui.search ?? newSearch()), n: 0, note: '' }); break;
    case 'srchtab': ui.search = tidyQuery(state, { tab: v as SearchTab, kind: '', lv: ui.search?.lv ?? 1, n: 0 }); break;
    case 'srchkind': ui.search = tidyQuery(state, { ...(ui.search ?? newSearch()), kind: v, n: 0, note: '' }); break;
    case 'srchlv': ui.search = tidyQuery(state, { ...(ui.search ?? newSearch()), lv: (ui.search?.lv ?? 1) + Number(v), n: 0, note: '' }); break;
    case 'srchgo': { const q = tidyQuery(state, ui.search ?? newSearch()); ui.search = q; withSea((M) => { const r = M.sonarSearch(state, q); ui.search = { ...q, n: r.next, note: r.note }; }); break; }
    case 'qtab': ui.questTab = v as 'chapter' | 'daily' | 'milestones'; forgetPaneScroll(); break;
    case 'evtab': ui.eventTab = v; forgetPaneScroll(); if (v === 'storm') void loadSurge(); if (v === 'hadal') void loadHadal(); break;
    case 'hadalqueue': {
      if (!gameServer) break;
      const res = await net<{ result: { ok: boolean; reason?: string; started?: boolean } }>('ad_hadal_queue', v === 'cancel' ? { cancel: true } : {});
      if (res) { if (!res.result.ok) toast(res.result.reason ?? 'Not possible', true); else toast(v === 'cancel' ? 'Registration withdrawn' : res.result.started ? '⚔ The Hadal War has begun!' : 'Registered: waiting for another Covenant'); }
      await loadHadal(); break;
    }
    case 'hadalenter': {
      if (!gameServer) break;
      openHadal((payload) => net('ad_hadal_view', payload), () => { void loadHadal(); });
      break;
    }
    case 'covtop': ui.covTop = v as NonNullable<UiState['covTop']>; ui.rallyJoin = null; forgetPaneScroll(); if (v === 'chat') void loadChat(); break;
    case 'covsolo': ui.covSolo = v as NonNullable<UiState['covSolo']>; forgetPaneScroll(); break;
    case 'covinv': ui.covInv = v as 'invite' | 'apply'; break;
    case 'covwar': ui.covWar = v as 'rallies' | 'crucible'; ui.rallyJoin = null; forgetPaneScroll(); break;
    case 'tip': if (v) toast(v, false, true); break;
    case 'info': ui.modal = { kind: 'info', key: v }; break;
    case 'qgo': {
      // A quest's GO: open the building, screen or map panel where it is done.
      ui.eng = null; ui.fleet = null; ui.queuesOpen = false; forgetPaneScroll();
      if (v.startsWith('b:')) {
        const b = v.slice(2), id = Object.keys(state.plots).find((k) => state.plots[k].building === b) ?? PLOTS.find((p) => p.fixed === b)?.id;
        ui.tab = 'base'; if (id) { ui.selectedPlot = id; ui.sheet = true; centerCityOn = id; }
      } else if (v === 'hunts' || v === 'gather' || v === 'map') { ui.tab = 'map'; ui.mapPanel = v === 'map' ? null : v; ui.selectedTile = null; }
      else if (v === 'barracks') openFleet('drydock');
      else if (v === 'research') openEngineering();
      else if (v === 'sublevel') { ui.tab = 'sublevel'; xpUi().mode = 'road'; }
      else if (v === 'freighter') { ui.tab = 'sublevel'; xpUi().mode = 'freighter'; }
      else if (v === 'crucible') { ui.tab = 'sublevel'; xpUi().mode = 'crucible'; void loadCrucibleTargets(); }
      else if (v === 'queues') { ui.tab = 'base'; ui.queuesOpen = true; }
      else if (v === 'intel') { ui.tab = 'map'; ui.modal = { kind: 'radar' }; }
      else if (v === 'covtech') { ui.tab = 'covenant'; ui.covTop = 'mine'; ui.covTab = 'doctrines'; }
      else ui.tab = (['heroes', 'sublevel', 'raids', 'base'].includes(v) ? v : 'base') as Tab;
      break;
    }
    case 'claimallquests': case 'claimalldaily': case 'claimallmilestones': {
      // Every claim lands first; one card then shows the lot.
      let n = 0, pts = 0; const got: Grant[] = [];
      if (act === 'claimallquests') {
        for (const m of pendingMail(state)) if ((await exec('claimmail', m.id)).ok) { n++; got.push(...m.grants); }
        const ch = P.currentChapter(state);
        for (const q of ch?.quests ?? []) { const [a, b] = P.questProgress(state, q); if (a >= b && !state.quests.claimed.includes(q.id) && (await exec('claimquest', q.id)).ok) { n++; got.push(...q.reward); } }
      }
      else if (act === 'claimalldaily') { for (const q of DAILY_QUESTS) if (P.dailyProgress(state, q.id) >= q.count && !state.daily.claimed.includes(q.id) && (await exec('claimdaily', q.id)).ok) { n++; pts += q.points; } }
      else for (const m of Cu.MILESTONES) if (Cu.milestoneReady(state, m) && (await exec('milestoneclaim', m.id)).ok) { n++; got.push(...m.reward); }
      if (n) celebrate({ tag: 'COMPLETE', title: `${n} Reward${n > 1 ? 's' : ''}`, grants: got, pts });
      break;
    }
    case 'eventclaimall': {
      const w = P.eventWindows(state).find((x) => x.def.id === v);
      let n = 0; const got: Grant[] = [];
      if (w) for (let i = 0; i < w.def.tiers.length; i++) { const pts = state.events.points[w.key] ?? 0; if (w.active && pts >= w.def.tiers[i].points && !(state.events.claimed[w.key] ?? []).includes(i) && (await exec('eventclaim', v, i)).ok) { n++; got.push(...w.def.tiers[i].reward); } }
      if (n && w) celebrate({ tag: 'EVENT COMPLETE', title: w.def.name, grants: got });
      break;
    }
    case 'questgo': {
      const st = P.TUTORIAL[state.tutorial.step];
      if (st) { ui.eng = null; ui.tab = st.tab as Tab; ui.queuesOpen = false; ui.mapPanel = null; forgetPaneScroll(); if (st.target.startsWith('build-')) { ui.selectedPlot = st.target.slice(6); ui.sheet = true; centerCityOn = ui.selectedPlot; } else ui.sheet = false; if (st.target === 'exp-fight') xpUi().mode = 'road'; }
      break;
    }
    case 'restore': { toast('Restoring purchases…'); const r = await purchaseService.restore(); toast(r.message, !r.ok); break; }
    case 'trenchsel': ui.modal = { kind: 'trench' }; break;
    case 'settrench': { const r = await exec('settrench', Number(v)); if (r.ok) { toast(`Trench #${v} is now your Trench`); ui.modal = null; } else result(r); break; }
    case 'gfx': { const g = v === 'high' ? 'high' : v === 'saver' ? 'saver' : 'balanced'; setGfx(g); toast(`Graphics: ${g === 'high' ? 'High' : g === 'saver' ? 'Battery Saver' : 'Balanced'}. Scenes pick it up as they reopen.`); break; }
    case 'saveexport': { let code = ''; try { code = btoa(unescape(encodeURIComponent(serialize(state)))); } catch { /* too big */ } ui.modal = { kind: 'savecode', mode: 'export', code }; break; }
    case 'savecopy': { const code = ui.modal?.kind === 'savecode' ? ui.modal.code ?? '' : ''; try { await navigator.clipboard.writeText(code); toast('Save code copied'); } catch { toast('Select the code and copy it', true); } break; }
    case 'saveimport': ui.modal = { kind: 'savecode', mode: 'import', code: null }; break;
    case 'saveimportgo': {
      if (ui.net) { toast('Restoring a save code works offline only', true); break; }
      const raw = (app.querySelector<HTMLTextAreaElement>('[data-input="sv-import"]')?.value || (ui.modal?.kind === 'savecode' ? ui.modal.code ?? '' : '')).trim();
      let next: GameState | null = null;
      try { next = deserialize(decodeURIComponent(escape(atob(raw)))); } catch { next = null; }
      if (!next) { ui.modal = { kind: 'savecode', mode: 'import', code: null, err: 'That code is not a valid save.' }; break; }
      state = next; save(store, state, SAVE_KEY); toast('Save restored'); location.reload(); return;
    }
    case 'tutskip': if ((await exec('tutskip')).ok) toast('Tutorial skipped: follow the Next Objective pill'); break;
    case 'build': {
      const pre = A.buildCheck(state, v);
      if (!pre.ok && pre.short) { ui.modal = { kind: 'getres', plot: v }; break; }
      const r = await exec('build', v); if (r.ok) playUi('build'); result(r); break;
    }
    case 'getres': ui.modal = { kind: 'getres', plot: v }; break;
    case 'resgo': {
      ui.modal = null;
      if (v === 'map') { ui.tab = 'map'; ui.place = 'map'; ui.sheet = false; break; }
      if (v === 'exchange') { ui.tab = 'store'; ui.shopTab = 'exchange'; ui.sheet = false; forgetPaneScroll(); break; }
      if (v.startsWith('plot:')) { ui.tab = 'base'; ui.place = 'base'; ui.interior = false; ui.selectedPlot = v.slice(5); ui.sheet = true; }
      break;
    }
    case 'buildnew': result(await exec('buildnew', v, el.dataset.b)); break;
    case 'preview': ui.modal = { kind: 'preview' }; break;
    // Settings live on the Commander screen; the pop-up remains for the steps that return to it (account deletion).
    case 'settings': if (ui.net && gameServer) ui.net.userId = gameServer.userId; ui.modal = null; ui.tab = 'commander'; ui.cmdTab = 'settings'; forgetPaneScroll(); break;
    case 'install': if (installPrompt) { void installPrompt.prompt(); installPrompt = null; ui.modal = null; } break;
    case 'biome': ui.modal = { kind: 'biome', id: v }; break;
    case 'lookbuy': { const it = LOOK_BY_ID[v]; if (!it) break; const r = await exec('lookbuy', v); if (r.ok) playUi('build'); result(r, `${it.name} is yours`); break; }
    case 'lookuse': { const r = await exec('lookuse', v); result(r, r.ok ? ((r as { name?: string }).name === 'On' ? 'Equipped' : 'Taken off') : undefined); break; }
    case 'introstep': if (ui.modal?.kind === 'intro') ui.modal = { kind: 'intro', step: v === 'skip' ? 99 : (ui.modal.step ?? 0) + 1 }; break;
    case 'closemodal': if (ui.modal?.kind === 'xreward') pulseFor(ui.modal.grants); if (ui.modal?.kind === 'intro' && sync) void exec('intro'); if (ui.modal?.kind === 'breachnotice') await exec('breachack'); ui.modal = null; break;
    case 'closemodal-selob': ui.modal = null; ui.tab = 'base'; ui.selectedPlot = 'p_magmacore'; ui.sheet = true; centerCityOn = 'p_magmacore'; break;
    case 'openoffer': ui.modal = { kind: 'offer', id: v }; break;
    case 'odds': ui.modal = { kind: 'odds' }; break;
    case 'storm': ui.modal = { kind: 'storm' }; break;
    case 'overdrive': result(await exec('overdrive'), 'Core Overdrive lit for 2 hours'); break;
    // Playtest only: jump the storm schedule (local saves; the game server keeps its own clock).
    case 'stormdebug': if (!ui.dev) break; if (sync) { toast('Storm playtest controls work on local saves only', true); break; } if (v === 'cell') addFuelCells(state, 1); else stormDebugSet(state, v as StormPhase); persist(); break;
    case 'beacon': ui.modal = { kind: 'beacon' }; break;
    case 'research': result(await exec('research', v)); break;
    case 'train': result(await exec('train', v, Math.floor(ui.trainCount[v] ?? 20))); break;
    case 'heal': result(await exec('heal')); break;
    case 'accelerator': result(await exec('accelerator', v, Math.floor(Number(el.dataset.min)))); break;
    case 'crystalfinish': result(await exec('crystalfinish', v)); break;
    case 'freefinish': {
      // The same check the button was drawn with, on the live timer and the live clock.
      const q = A.findQueue(state, v);
      if (!q) { toast('That timer has already finished'); break; }
      if (!A.canFreeFinish(state, q)) { toast(`Free Finish opens with ${Math.round(A.freeFinishLimitMs(state) / 60000)} min left`, true); break; }
      result(await exec('freefinish', v));
      break;
    }
    case 'help': result(await exec('help', v), 'Covenant help requested'); break;
    // More march queues: Fleet Coordination in the Research tree, or the March Packs in the Shop (glowing).
    case 'researchnode': { const r = RESEARCH_BY_ID[v]; ui.modal = null; ui.mapPanel = null; openEngineering(r?.branch); if (r && ui.eng) ui.eng.node = v; break; }
    case 'marchpacks': {
      ui.modal = null; ui.queuesOpen = false; ui.mapPanel = null; const r = shopRoute('builder'); ui.tab = 'store'; ui.shopTab = r.tab; if (r.ex) ui.exTab = r.ex; ui.dealTab = 'march'; forgetPaneScroll();
      heroFlash = { sel: `.sc:has(.sc-buy[data-v^="march_pack"])`, tab: 'store', until: Date.now() + 2600, scrolled: false };
      break;
    }
    case 'gotostore': { const r = shopRoute(v); ui.modal = null; ui.tab = 'store'; ui.shopTab = r.tab; if (r.ex) ui.exTab = r.ex; forgetPaneScroll(); break; }
    case 'shoptab': ui.shopTab = v as ShopTab; forgetPaneScroll(); break;
    case 'packtab': ui.packTab = v as PackTab; forgetPaneScroll(); break;
    case 'packitem': ui.modal = { kind: 'packitem', id: v, n: 1 }; break;
    case 'packq': if (ui.modal?.kind === 'packitem') { ui.modal.q = v; ui.modal.n = 1; } break;
    case 'packgo': {
      ui.modal = null; forgetPaneScroll();
      if (v === 'shop') { ui.tab = 'store'; ui.shopTab = 'stock'; }
      else if (v === 'relay') ui.modal = { kind: 'beacon' };
      else if (v === 'forge') { ui.tab = 'sublevel'; xpUi().mode = 'road'; xpUi().panel = 'skills'; }
      else if (v === 'map') { ui.tab = 'map'; ui.place = 'map'; }
      else if (v === 'heroes') { ui.tab = 'heroes'; ui.heroDetail = false; }
      else if (v === 'events') ui.tab = 'events';
      break;
    }
    case 'packuse': {
      const m = ui.modal; if (m?.kind !== 'packitem') break;
      const it = packItem(state, m.id); if (!it?.use) break;
      if (it.use === 'veil') {
        const tier = it.id.slice(5); if (!G.isVeilTier(tier)) break;
        if (G.veiled(state) && !G.veilCooldown(state)) { ui.modal = { kind: 'veilconfirm', tier }; break; }
        ui.modal = null; result(await exec('veiluse', tier), `${G.VEILS[tier].name} raised`); break;
      }
      if (it.use === 'battery') { const kind = it.id as 'cell' | 'pack', n = Math.max(1, Math.min(m.n, it.count)); const r = await exec('usebattery', kind, n); result(r, `+${n * (kind === 'cell' ? E.CELL_CHARGE : E.HEAVY_CHARGE)} Oxygen (O₂)`); }
      else { const q = m.q ?? [...state.queues.build, state.queues.research, state.queues.train, state.queues.repair].find((x) => x && x.endAt > state.now)?.id; if (!q) break; const n = Math.max(1, m.n); result(await exec('accelerator', q, n * it.minutes!), 'Timer shortened'); }
      if (!packItem(state, m.id)) ui.modal = null; else m.n = 1;
      break;
    }
    case 'extab': ui.exTab = v as ExTab; forgetPaneScroll(); break;
    case 'dealtab': ui.exTab = 'packs'; ui.dealTab = v as UiState['dealTab']; forgetPaneScroll(); break;
    case 'stockbuy': { const lot = stockShelf(state).lots[Number(v)]; const r = await exec('stockbuy', Number(v)); if (r.ok && lot) celebrate({ title: 'Quartermaster', grants: lot.grants }); else result(r); break; }
    case 'stockrefresh': result(await exec('stockrefresh'), 'New stock on the shelf'); break;
    case 'batteryprompt': ui.modal = { kind: 'battery' }; break;
    // Sonar Radar: opening it marks the contacts as seen (the NEW labels show on this first view).
    case 'radar': ui.modal = { kind: 'radar' }; render(); void exec('intelseen'); return;
    case 'intellocate': ui.modal = null; ui.tab = 'map'; ui.selectedTile = `intel:${v}`; withSea((M) => M.locateIntel(state, v)); break;
    case 'inteldispatch': { const r = await exec('inteldispatch', v, ...fleetArgs()); result(r, 'Dispatched: the fleet is on its way'); if (r.ok) ui.marchHeroes = []; break; }
    case 'intelclaim': {
      const before = state.intel.level, grants = state.intel.contacts.find((c) => c.id === v)?.reward ?? [], r = await exec('intelclaim', v);
      if (r.ok) { celebrate({ tag: 'COMPLETE', title: 'Sonar Contact', grants }); if (state.intel.level > before) toast(`Radar Array Lv. ${state.intel.level}! +1 Sonar Beacon`); } else result(r);
      break;
    }
    case 'intelrefresh': result(await exec('intelrefresh'), '📡 Fresh Sonar Contacts on the scope'); break;
    case 'usebattery': { const r = await exec('usebattery', v || 'pack'); result(r, `+${v === 'cell' ? E.CELL_CHARGE : E.HEAVY_CHARGE} Oxygen (O₂)`); break; }
    case 'crystalrefill': result(await exec('crystalrefill'), `+${E.REFILL_CHARGE} Oxygen (O₂)`); break;
    // Every paid pack asks first: the confirmation lists exactly what is bought and for how much. Free claims go straight through.
    // Owner tools, Free Shop Packs ON: a Shop pack or offer is claimed for $0 straight away, no checkout.
    case 'buy': if (freePacksOn(state)) { await claimFreePack(v); break; }
      if (SKU_BY_ID[v.startsWith('sku:') ? v.slice(4) : v]?.price.kind === 'free') purchased(await buy(v)); else ui.modal = { kind: 'confirmbuy', ref: v }; break;
    case 'buyoffer': if (performance.now() - offerPoppedAt < OFFER_TAP_GUARD_MS) break;
      if (freePacksOn(state)) { await claimFreePack(v); break; }
      ui.modal = { kind: 'confirmbuy', ref: v, offer: true }; break;
    case 'confirmbuy': { const c = ui.modal; if (c?.kind !== 'confirmbuy') break; const r = await buy(c.ref); if (purchased(r) && ui.modal === c) ui.modal = null; break; }
    case 'claimcard': { const before = structuredClone(state); const r = await exec('claimcard', v); if (r.ok) celebrate({ title: 'Supply Card', grants: cardDaily(before, v === 'elite' ? 'elite' : 'basic'), chest: 'crate_open' }); else result(r); break; }
    case 'passclaim': { const lv = PASS_TRACK[Number(v) - 1], track = el.dataset.track === 'premium' ? 'premium' : 'free'; const r = await exec('passclaim', Number(v), track); if (r.ok && lv) celebrate({ tag: 'COMPLETE', title: `Abyssal Pass · Tier ${v}`, grants: lv[track] }); else result(r); break; }
    case 'skinview': if (v) { ui.modal = { kind: 'skin', id: v }; } break;
    case 'equipskin': result(await exec('equipskin', v), 'Dome skin equipped'); break;
    case 'selhero': ui.selectedHero = v; ui.heroDetail = true; break;
    // OPEN THE ROSTER (Relay contacts): close the reveal (it replaced the Relay pop-up, so both go), show the Heroes
    // roster and glow the hero who just came up so they can be opened and upgraded at once.
    case 'openroster': {
      clearTimeout(revealTimer); ui.modal = null; ui.relocating = false; ui.terrPlace = null; ui.eng = null; ui.fleet = null;
      ui.tab = 'heroes'; ui.heroDetail = false; ui.queuesOpen = false; ui.sheet = false; ui.mapPanel = null; forgetPaneScroll();
      if (v && HERO_BY_ID[v]) { ui.selectedHero = v; heroFlash = { sel: `.hr-card[data-v="${CSS.escape(v)}"]`, tab: 'heroes', until: Date.now() + 2600, scrolled: false }; }
      break;
    }
    case 'recruit': {
      const key = v === 'gold' ? 'gold' : 'silver';
      const r = await exec('recruit', key, Number(el.dataset.n ?? 1));
      const results = r.scans ?? [];
      if (results.length) { startReveal(key, results); } else result(r);
      break;
    }
    case 'relayfree': ui.modal = null; ui.heroDetail = false; ui.tab = 'quests'; ui.questTab = 'daily'; forgetPaneScroll(); break;
    case 'rvskip': if (ui.modal?.kind === 'recruit') { ui.modal.at = 0; clearTimeout(revealTimer); } break;
    case 'recruitfree': {
      const key = v === 'gold' ? 'gold' : 'silver';
      const r = await exec('recruitfree', key);
      if (r.scans?.length) startReveal(key, r.scans); else result(r);
      break;
    }
    case 'beaconfree': if ((await exec('beaconfree')).ok) toast('Free Standard Relay Beacon claimed'); break;
    case 'herostar': result(await exec('herostar', v)); break;
    case 'herorecruit': { const r = await exec('herorecruit', v); if (r.ok) { ui.modal = null; toast(`${HERO_BY_ID[v]?.name ?? 'Hero'} joins your command!`); } else toast(r.reason ?? 'Not yet', true); break; }
    case 'heropromote': { const r = await exec('heropromote', v); if (r.ok) toast(r.name === 'rank' ? 'New Clearance Rank: Trench and Sortie Skills strengthen' : 'Promoted a sub-tier'); else toast(r.reason ?? 'Not yet', true); break; }
    case 'heroblank': { const r = await exec('heroblank', v, Number(el.dataset.n ?? 1)); if (r.ok) toast('Blank BioTags converted'); else toast(r.reason ?? 'Not possible', true); break; }
    case 'findtags': ui.modal = { kind: 'findtags', heroId: v }; break;
    case 'findgo': {
      ui.modal = null; ui.heroDetail = false;
      if (v === 'relay') ui.modal = { kind: 'beacon' };
      else if (v === 'hunt') pressAct('tab', 'map');
      else { pressAct('tab', 'sublevel'); xpUi().mode = 'hub'; }
      break;
    }
    case 'herolevel': { const r = await exec('herolevel', v, Number(el.dataset.n || 1)); result(r, r.ok ? `Level ${r.name ?? ''}` : undefined); break; }
    case 'skillup': result(await exec('skillup', v, Number(el.dataset.i))); break;
    case 'evremind': { const on = toggleReminder(v); scheduleNotifications(state, 0); toast(on ? '🔔 Reminder on for this event' : '🔕 Reminder off for this event'); break; }
    case 'stance': { const id = el.dataset.p ?? 'balanced'; const r = await exec('stance', v, id); result(r, `${v === 'attack' ? 'Attack' : 'Defence'} stance: ${({ balanced: 'Balanced', assault: 'Assault', shield: 'Shield Wall' } as Record<string, string>)[id] ?? id}`); break; }
    case 'gridroute': { const r = await exec('gridroute', v); result(r, `⚡ Grid surplus: ${({ balanced: 'Balanced', industry: 'Industry', research: 'Research', shipyard: 'Shipyard' } as Record<string, string>)[v] ?? v}`); break; }
    case 'spartoggle': { const cur = state.sparring?.heroes ?? []; const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]; result(await exec('sparset', next)); break; }
    case 'sparclaim': { const before = Object.values(state.heroes).reduce((a, h) => a + (h?.level ?? 0), 0); const r = await exec('sparclaim'); const up = Object.values(state.heroes).reduce((a, h) => a + (h?.level ?? 0), 0) - before; result(r, `⚔ Sparring XP claimed${up > 0 ? `: +${up} level${up === 1 ? '' : 's'}` : ''}`); break; }
    case 'herofav': { const pin = !state.favHeroes?.includes(v); const r = await exec('herofav', v); result(r, pin ? '★ Pinned as a favourite' : 'Unpinned'); break; }
    case 'gearswap': { const w = el.dataset.w ?? ''; const r = await exec('gearswap', v, w); result(r, `Gear swapped with ${HERO_BY_ID[w]?.name.split(' ')[0] ?? 'that hero'}`); break; }
    case 'gearopen': ui.modal = { kind: 'gear', heroId: v, slot: el.dataset.slot as GearSlot }; break;
    case 'gear': { const r = await exec('gear', v, el.dataset.slot, Number(el.dataset.n || 1)); toast(r.ok ? `Enhanced ${r.name ?? ''}`.trim() : r.reason ?? 'Not enough Ore, Gas or Alloy', !r.ok); break; }
    case 'gearstar': { const r = await exec('gearstar', v, el.dataset.slot); toast(r.ok ? '★ Mastery star reforged' : r.reason ?? 'Not enough Pulse Filaments', !r.ok); break; }
    case 'claimquest': { const q = P.currentChapter(state)?.quests.find((x) => x.id === v); if ((await exec('claimquest', v)).ok && q) celebrate({ tag: 'COMPLETE', title: 'Chapter Quest', grants: q.reward }); break; }
    case 'chapterchest': {
      // Lift the lid first so the player sees the chest open, then land the claim (which moves to the next chapter).
      if (!chapterAnim.opening && document.querySelector('.cc-chest')) { chapterAnim.opening = true; render(); await new Promise((res) => setTimeout(res, lidMs())); }
      const done = P.currentChapter(state);
      const r = await exec('chapterchest'); chapterAnim.opening = false;
      if (r.ok && done) celebrate({ tag: 'CHAPTER CLEAR', title: `Chapter ${done.n} Clear`, grants: done.chest, chest: 'chest_chapter_open' });
      else render();
      break;
    }
    case 'claimmail': { const m = pendingMail(state).find((x) => x.id === v); if ((await exec('claimmail', v)).ok && m) celebrate({ title: 'Mail', grants: m.grants, chest: 'crate_open' }); break; }
    case 'claimdaily': { const q = DAILY_QUESTS.find((x) => x.id === v); const r = await exec('claimdaily', v); if (r.ok && q) celebrate({ tag: 'COMPLETE', title: 'Daily Directive', grants: [], pts: q.points }); else result(r); break; }
    case 'dailymilestone': { const m = DAILY_MILESTONES[Number(v)]; if ((await exec('dailymilestone', Number(v))).ok && m) celebrate({ title: 'Activity Chest', grants: m.reward, chest: `chest_${m.points}_open` }); break; }
    // ---- Something to tap the moment the game opens (ui/engage.ts) ----
    case 'salvagechest': { const g = X.salvageGrants(X.salvage(state).loot); const r = await exec('claimidle'); if (r.ok && g.length) celebrate({ tag: 'AFK SALVAGE', title: 'Salvage Chest', grants: g, chest: 'crate_open' }); else if (r.ok) toast('The Salvage Chest is still filling'); else result(r); break; }
    case 'signin': ui.modal = { kind: 'signin' }; break;
    case 'cmdrank': ui.modal = { kind: 'cmdrank' }; break;
    case 'passopen': ui.modal = { kind: 'abyssalpass' }; break;
    case 'passclaimall': { const g: Grant[] = []; const lv = passLevel(state.seasonPass.xp); for (const t of PASS_TRACK) { if (t.level > lv) break; if (!state.seasonPass.claimedFree.includes(t.level)) g.push(...t.free); if (state.seasonPass.premium && !state.seasonPass.claimedPremium.includes(t.level)) g.push(...t.premium); }
      const r = await exec('passclaimall'); if (r.ok) celebrate({ tag: 'COMPLETE', title: 'Abyssal Pass', grants: g }); else result(r); break; }
    case 'cmdpoints': { const pts = Cr.cmdPointsFor(Cr.cmdStreakNext(state)); const r = await exec('cmdpoints'); if (r.ok) toast(`+${pts} Commander Points`); else result(r); break; }
    case 'cmdchest': { const g = Cr.cmdChestGrants(state); const r = await exec('cmdchest'); if (r.ok) celebrate({ tag: 'COMMANDER RANK', title: 'Daily Free Chest', grants: g, chest: 'chest_50_open' }); else result(r); break; }
    case 'signinall': {
      const got: Grant[] = [];
      if (P.loginClaimable(state)) { const g = LOGIN_REWARDS[P.nextLoginDay(state)]; if ((await exec('claimlogin')).ok && g) got.push(...g); }
      if (P.loginBonusReady(state)) { const g = Lv.LOGIN_BONUS[P.loginBonusIdx(state)]; if ((await exec('claimloginbonus')).ok && g) got.push(...g); }
      if (got.length) celebrate({ tag: `DAY ${((state.login.streak - 1) % 7) + 1}`, title: '7-Day Sign-In', grants: got, chest: 'chest_50_open' }); else toast('Nothing to claim yet');
      break;
    }
    case 'liveclaim': { const id = v as import('./core/liveops').LiveId, i = Number(el.dataset.i), t = Lv.LIVE_BY_ID[id]?.tiers[i]; const r = await exec('liveclaim', v, i); if (r.ok && t) celebrate({ tag: `${fmtNum(t.points)} PTS`, title: Lv.LIVE_BY_ID[id].name, grants: t.reward }); else result(r); break; }
    case 'liveclaimall': {
      const id = (v || undefined) as import('./core/liveops').LiveId | undefined;
      const got = Lv.LIVE_EVENTS.filter((e) => !id || e.id === id).flatMap((e) => e.tiers.filter((t, i) => Lv.livePoints(state, e.id) >= t.points && !(Lv.live(state).got[e.id] ?? []).includes(i)).flatMap((t) => t.reward));
      const r = await exec('liveclaimall', v); if (r.ok) celebrate({ tag: 'MILESTONES', title: id ? Lv.LIVE_BY_ID[id].name : 'Live Events', grants: got }); else result(r); break;
    }
    // Events → GO: leave the Events tab for the screen where the points are earned, with the right drawer already open.
    // ---- The Dome's engagement loops (core/loops.ts, ui/loopsui.ts) ----
    case 'harvest': {
      const c = Lp.harvestCache(state, v), r = await exec('harvest', v);
      if (r.ok && c) flyBurst({ from: el.getBoundingClientRect(), to: barTarget(c.resource), icon: resIcon(c.resource, 'fly-res'), n: 8, text: plus(r.gained ?? c.amount) });
      else if (!r.ok) result(r);
      break;
    }
    case 'bubdone': { const d = takeDone(v); if (d) burstDone(el, d); break; }
    case 'fpopen': ui.modal = { kind: 'firstpack' }; break;
    case 'railfold': toggleRailFold(); break;
    case 'spin': {
      const [n, pay] = v.split(':');
      const r = await exec('spin', n === '10' ? 10 : 1, pay);
      if (r.ok && r.picks?.length) playSpin(state, r.picks, () => render()); else result(r);
      break;
    }
    case 'rmile': { const i = Number(v), g = Lp.mileGrant(state, i), r = await exec('rmile', i); if (r.ok) celebrate({ title: `${Lp.ROULETTE_MILES[i]}-Spin Chest`, grants: [g], chest: 'chest_100_open' }); else result(r); break; }
    case 'automode': { const r = await exec('automode', v); if (r.ok) toast(v === 'hunt' ? 'Idle fleets will hunt Sea Monsters while you are away' : 'Idle fleets will dredge Strata Pockets while you are away'); else result(r); break; }
    case 'autohaul': { const h = loops(state).haul, r = await exec('autohaul'); if (r.ok && h) celebrate({ title: h.mode === 'dredge' ? 'Auto-Dredge Haul' : 'Auto-Hunt Haul', grants: h.grants, chest: 'crate_open', note: `${h.fleets} idle fleet${h.fleets === 1 ? '' : 's'} · ${fmtTime(h.awayMs / 1000)} away` }); else result(r); break; }
    case 'packgift': {
      const list = v === 'all' ? Lp.packGifts(state) : Lp.packGifts(state).filter((g) => g.id === v), r = await exec('packgift', v);
      if (r.ok) celebrate({ title: list.length > 1 ? `${list.length} Covenant Gift Chests` : 'Covenant Gift Chest', grants: list.flatMap((g) => Lp.giftGrants(g.usd)), chest: 'chest_75_open' }); else result(r);
      break;
    }
    case 'evgo': {
      if (v === 'roulette') { ui.modal = null; ui.sheet = false; ui.tab = 'events'; ui.eventTab = 'roulette'; forgetPaneScroll(); break; }
      ui.modal = null; ui.sheet = false; ui.eng = null; ui.fleet = null; ui.selectedTile = null; forgetPaneScroll();
      if (v === 'mobilize') { ui.tab = 'base'; ui.mapPanel = null; ui.queuesOpen = true; break; }
      if (v === 'hunt' || v === 'dredge') {
        ui.queuesOpen = false; ui.tab = 'map'; ui.mapPanel = 'search';
        const q = ui.search ?? newSearch();
        ui.search = tidyQuery(state, { ...q, tab: v === 'hunt' ? 'beast' : 'pocket', n: 0, note: '' });
        break;
      }
      if (v === 'covenant') { ui.tab = 'covenant'; ui.covTop = 'mine'; ui.covTab = 'territory'; break; }
      if (v === 'trench') { ui.tab = 'map'; ui.mapPanel = null; break; }
      break;
    }
    case 'livego': if (v === 'trial') { ui.modal = null; pressAct('tab', 'sublevel'); xpUi().mode = 'trial'; forgetPaneScroll(); void loadTrialBoard(); } break;
    case 'intelchest': { const i = Number(v), c = I.INTEL_DAILY[i]; const r = await exec('intelchest', i); if (r.ok && c) celebrate({ tag: `${c.at} MISSIONS`, title: 'Sonar Intel Chest', grants: c.grants, chest: 'chest_75_open' }); else result(r); break; }
    case 'welcomeclaim': { const m = ui.modal; if (m?.kind === 'welcomeback') celebrate({ tag: 'OFFLINE', title: 'Welcome Back!', grants: [{ type: 'resources', bag: m.w.gains as Partial<Record<ResourceId, number>> }], note: 'Produced while you were away' }); else ui.modal = null; break; }
    case 'claimlogin': { const kept = P.loginGraceUsed(state), g = LOGIN_REWARDS[P.nextLoginDay(state)]; if ((await exec('claimlogin')).ok) { celebrate({ tag: `DAY ${state.login.streak}`, title: 'Login Streak', grants: g ?? [] }); if (kept) toast(`You missed a day, and your streak was kept: Day ${state.login.streak}`); } break; }
    case 'supply': { const g = P.supplyChestContents(state); const r = await exec('supply'); if (r.ok) celebrate({ title: 'Supply Drop', grants: g, chest: 'crate_open' }); else toast('The next supply drop is still on its way', true); break; }
    case 'covgiftall': {
      const got: Grant[] = [];
      for (const g of covGifts(state).filter((x) => x.ready)) if ((await exec('covgift', g.id)).ok) got.push(...g.grants);
      if (got.length) celebrate({ tag: 'COVENANT', title: 'Covenant Gifts', grants: got, chest: 'chest_75_open' }); else toast('No gifts ready yet');
      break;
    }
    case 'covgift': { const g = covGifts(state).find((x) => x.id === v); const r = await exec('covgift', v); if (r.ok && g) celebrate({ title: g.name, grants: g.grants, chest: 'chest_50_open' }); else result(r); break; }
    case 'eventclaim': { const w = P.eventWindows(state).find((x) => x.def.id === v), tier = w?.def.tiers[Number(el.dataset.i)]; if ((await exec('eventclaim', v, Number(el.dataset.i))).ok && w && tier) celebrate({ tag: 'EVENT COMPLETE', title: w.def.name, grants: tier.reward }); break; }
    case 'bounty': battle(await exec('bounty', v)); break;
    case 'expfight': await openExp(X.exp(state).stage + 1); return;
    case 'watchbattle': { const r = state.reports.find((x) => x.id === v); if (r) showBattle(r); return; }
    // Kill Cam: a selection patches the Battle Log in place, so the clip is never interrupted by a re-render.
    case 'kcselect': kcSelect(Number(v)); return;
    case 'kcreplay': kcReplay(); return;
    case 'kcstep': kcStep(Number(v)); return;
    case 'kcauto': kcAuto(); return;
    case 'kcfold': kcFold(v); break;
    case 'claimidle': { const grants = X.salvageGrants(X.salvage(state).loot); if ((await exec('xclaim')).ok) celebrate({ title: 'Salvage', grants, chest: 'crate_open' }); break; }
    case 'crucible': battle(await exec('crucible', Number(v))); break;
    case 'board': ui.board = v as Board; void refreshBoard(); break;
    case 'seltile': ui.selectedTile = v || null; if (v) ui.mapPanel = null; break;
    // A coordinate tapped in chat, a dispatch or a report: open the Trench Map there and ping the spot.
    case 'gocoord': { const [X, Y] = v.split(',').map(Number); if (!inGrid(X) || !inGrid(Y)) break; ui.modal = null; ui.queuesOpen = false; ui.tab = 'map'; ui.mapPanel = null; ui.selectedTile = null; withSea((M) => { M.locateCoord(X, Y, false); M.pingCoord(X, Y); }); break; }
    case 'monster': await launch({ type: 'monster', id: v }); break;
    // Hostile acts go through the Ghost Veil check: a veiled Commander gets the shatter warning first.
    case 'attacktile': case 'scout': case 'raid': case 'scoutreal': case 'raidreal': await hostile(act, v); break;
    case 'veilproceed': { const m = ui.modal; ui.modal = null; if (m?.kind === 'veilshatter') await hostile(m.act, m.v, true); break; }
    case 'truceproceed': {
      const m = ui.modal; ui.modal = null;
      if (m?.kind !== 'truceconfirm') break;
      if (m.act === 'gather') { const r = await exec('gather', m.v, ...fleetArgs()); result(r, '⛏ Contest launched'); if (r.ok) { ui.marchHeroes = []; ui.selectedTile = null; } }
      else await hostile(m.act, m.v, false, true);
      break;
    }
    case 'veil': ui.modal = { kind: 'veil' }; break;
    // Perimeter Sonar: the alert bar, its Defense Response Drawer and the ping.
    case 'sonardrawer': sonar.toggleDrawer(); break;
    // Incoming Fleet: a tap on a hostile sub or its commander's dome; Inspect Attacker glides to their Home Dome;
    // Defend opens the Defense Response drawer on that contact.
    case 'foefleet': if (v) { ui.modal = { kind: 'foefleet', id: v }; ui.selectedTile = null; } break;
    case 'foeinspect': case 'foelocate': {
      const t = Sn.threats(state).find((x) => x.id === v), at = t?.from; ui.modal = null;
      if (!at) { toast('That contact is gone from the sonar', true); break; }
      ui.queuesOpen = false; ui.tab = 'map'; ui.mapPanel = null; ui.selectedTile = act === 'foeinspect' && t.dome ? t.dome : null;
      withSea((M) => { M.locateCoord(at.X, at.Y, act === 'foeinspect' && !!t.dome); M.pingCoord(at.X, at.Y); });
      break;
    }
    case 'foedefend': ui.modal = null; sonar.setFocus(v); sonar.openDrawer(); break;
    case 'sonarfocus': sonar.setFocus(v); break;
    case 'sonarack': sonar.acknowledge(state); break;
    case 'sonarveil': {
      const tier = G.VEIL_TIERS.find((t) => G.veilCount(state, t) > 0);
      if (!tier) { ui.modal = { kind: 'veil' }; break; }
      result(await exec('veiluse', tier), `🛡 ${G.VEILS[tier].name} raised over the Home Dome`);
      break;
    }
    case 'sonargarrison': {
      const t = Sn.threats(state).find((x) => x.id === v);
      const r = await exec('sonargarrison', v);
      if (!r.ok) { result(r, ''); break; }
      const g = Sn.garrisonFor(state, v);
      toast(g?.dome ? `📡 Tether Support called · ${g.name} is en route to your Home Dome` : '📡 Reinforcement ping sent to your Covenant');
      // Online, the ping also goes out on the Covenant channel with the coordinates and the clock.
      if (t && ui.net?.covenants?.mine) {
        const left = Math.max(0, Math.ceil((t.arriveAt - state.now) / 1000));
        const text = `📡 SONAR ALERT: ${t.tag ? `[${t.tag}] ` : ''}${t.name} → my ${t.target === 'pocket' ? t.label : Sn.TARGET_NAME[t.target]}${t.at ? ` (${t.at.X}, ${t.at.Y})` : ''} · T-${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · Tether Support requested!`;
        void net('ad_chat_send', { channel: 'pact', text: text.slice(0, 200) });
      }
      break;
    }
    case 'sonarconvoy': ui.modal = null; ui.tab = 'sublevel'; xpUi().mode = 'freighter' as OpsMode; frUi().tab = 'convoy'; forgetPaneScroll(); break;
    // Thermal Breach: the status screen (a tap on the burning dome or its chip), its two actions, and the forced-teleport notice.
    case 'breach': ui.modal = { kind: 'breach' }; break;
    case 'extinguish': result(await exec('extinguish'), 'Thermal Breach extinguished'); break;
    case 'repairhull': { const r = await exec('repairhull'); result(r, `Hull repaired to ${hullPct(state)}%`); break; }
    case 'breachdome': ui.modal = null; ui.tab = 'map'; ui.mapPanel = null; ui.selectedTile = homeTile(state.world).id; break;
    case 'breachack': await exec('breachack'); ui.modal = null; break;
    case 'breachgo': { await exec('breachack'); ui.modal = null; ui.tab = 'map'; ui.mapPanel = null; ui.selectedTile = null; const h = tilePos(homeTile(state.world)), c = toCoord(h.x, h.y); withSea((M) => M.locateCoord(c.X, c.Y, false)); break; }
    case 'veiluse': {
      if (!G.isVeilTier(v)) break;
      // Raising one over an active veil overwrites its timer: ask first.
      if (G.veiled(state) && G.veilCount(state, v) > 0 && !G.veilCooldown(state)) { ui.modal = { kind: 'veilconfirm', tier: v }; break; }
      const r = await exec('veiluse', v);
      result(r, `${G.VEILS[v].name} raised`);
      break;
    }
    case 'veiloverwrite': {
      if (!G.isVeilTier(v)) break;
      const r = await exec('veiluse', v, true);
      result(r, `${G.VEILS[v].name} raised: timer overwritten`);
      ui.modal = { kind: 'veil' };
      break;
    }
    case 'seltarget': ui.selectedTarget = v; scrollAfter = '#raid-detail'; break;
    case 'refreshtargets': await loadTargets(); break;
    case 'netcovcreate': await covAction('ad_pact_create', { name: ui.forms.covName, tag: ui.forms.covTag }, 'Covenant founded!'); break;
    case 'netcovjoin': await covAction('ad_pact_join', { id: v }, 'Welcome to the Covenant!'); break;
    case 'netcovleave': {
      // Confirmed on the Covenant's Settings page (no browser pop-up); a Warlord's chosen heir goes with it.
      if (v !== 'confirm') { ui.covTab = 'settings'; ui.covLeaveAsk = '-'; break; }
      const heir = (app.querySelector<HTMLSelectElement>('[data-input="f-heir"]')?.value) || undefined;
      await covAction('ad_pact_leave', heir ? { heir } : {}, 'You left the Covenant'); ui.covLeaveAsk = null; ui.covTab = 'home'; break;
    }
    case 'covleaveask': ui.covLeaveAsk = v || null; break;
    case 'covhead': ui.covHead = !ui.covHead; break;
    case 'covgo':
      // Dashboard buttons that open systems living elsewhere.
      if (v === 'rallies') { ui.covTop = 'war'; ui.covWar = 'rallies'; }
      else if (v === 'gifts') ui.covTop = 'gifts';
      else if (v === 'events') { ui.covTop = 'war'; ui.covWar = 'crucible'; }
      else if (v === 'shop') { ui.tab = 'store'; ui.shopTab = 'covenant' as ShopTab; }
      forgetPaneScroll(); break;
    case 'chatchan': ui.chat.channel = v as UiState['chat']['channel']; if (v !== 'private') ui.chat.to = null; void loadChat(); break;
    case 'chatbar': ui.chat.bar = v as ChatChan; markSeen(ui.chat, ui.chat.bar, latestAt(ui.chat.bar)); break;
    case 'chatopen': ui.chat.open = true; ui.chat.channel = ui.chat.bar; void loadChat(); break;
    case 'chatclose': ui.chat.open = false; break;
    case 'chatdm': ui.chat.to = { id: v, name: el.dataset.p ?? '' }; ui.chat.channel = 'private'; void loadChat(); break;
    case 'chatto': ui.chat.to = null; break;
    // ---- Avatars ----
    case 'avatarpick': cancelCrop(); ui.modal = { kind: 'avatar' }; break;
    case 'avatarset': {
      if (ui.net) { const r = await net<{ result?: { ok: boolean; reason?: string } }>('ad_avatar_set', { portrait: v }); if (r?.result?.ok) toast('Avatar set'); }
      else result(await exec('avatar', v), 'Avatar set');
      break;
    }
    case 'avatarcropok': {
      const f = finishCrop();
      if (!f.ok) { toast(f.reason, true); break; }
      if (ui.net) {
        const r = await net<{ result?: { ok: boolean; reason?: string } }>('ad_avatar_set', { image: f.url });
        if (r?.result?.ok) { toast(r.result.reason ?? 'Photo set'); ui.modal = { kind: 'avatar' }; } else toast(r?.result?.reason ?? 'That photo cannot be used', true);
      } else {
        // Offline nobody else sees it: it is yours at once.
        if (!O_isPortrait(state.avatarPortrait)) state.avatarPortrait = O_isPortrait(state.avatar) ? state.avatar : undefined;
        state.avatar = 'custom'; state.avatarImg = f.url; state.avatarStatus = 'ok'; state.avatarAt = state.now; persist();
        toast('Photo set'); ui.modal = { kind: 'avatar' };
      }
      break;
    }
    case 'avatarqueue': ui.modal = { kind: 'avatarqueue', list: null }; render(); { const r = await net<{ list: { userId: string; name: string; image: string; reports: number }[] }>('ad_avatar_queue'); if (ui.modal?.kind === 'avatarqueue') ui.modal = { kind: 'avatarqueue', list: r?.list ?? [] }; } break;
    case 'avatarreview': { const r = await net<{ list: { userId: string; name: string; image: string; reports: number }[] }>('ad_avatar_review', { userId: v, ok: el.dataset.p === 'ok' }); if (r && ui.modal?.kind === 'avatarqueue') ui.modal = { kind: 'avatarqueue', list: r.list }; break; }
    case 'avatarreport': if (confirm('Report this photo as inappropriate?')) { const r = await net('ad_avatar_report', { userId: v }); if (r) toast('Reported — thank you'); } break;
    case 'chatsend': await sendChat(); break;
    case 'chatreport': {
      const ch = ui.chat.channel, m = ch === 'system' ? undefined : ui.chat.feeds[ch].find((x) => x.id === v);
      if (m && confirm(`Report this message from ${m.name}?`)) { const r = await net('ad_chat_report', { messageId: m.id, senderId: m.senderId, text: m.text, channel: ch }); if (r) toast('Reported — thank you'); }
      break;
    }
    // ---- The Covenant charter (members, Warlord Badges, flags, the Warlord's controls) ----
    case 'covpage': ui.covPage = v as NonNullable<UiState['covPage']>; ui.covMember = null; ui.covDraft = null; forgetPaneScroll(); break;
    case 'covmem': ui.covMember = ui.covMember === v ? null : v; break;
    case 'covtier': await charterOp('tier', { member: v, tier: Number(el.dataset.p) }, ['covtier', v, Number(el.dataset.p)], 'Tier set'); break;
    case 'covbadge': {
      const has = !!charterOf(state, ui)?.roster.find((m) => m.id === v || (v === 'you' && m.you))?.badges.includes(el.dataset.p as BadgeId);
      await charterOp('badge', { member: v, badge: el.dataset.p, on: !has }, ['covbadge', v, el.dataset.p, !has], has ? 'Badge taken back' : 'Badge awarded');
      break;
    }
    case 'covremove': if (confirm('Remove this member from the Covenant?')) { await charterOp('remove', { member: v }, ['covremove', v], 'Member removed'); ui.covMember = null; } break;
    case 'covflag': await charterOp('flag', { flag: Number(v) }, ['covflag', Number(v)], 'Flag raised'); break;
    case 'covpick': if (confirm(`Unlock ${O.FLAG_BY_ID[Number(v)]?.name ?? 'this flag'} for good with your prestige pick?`)) await charterOp('pick', { flag: Number(v) }, ['covpick', Number(v)], 'Prestige flag unlocked'); break;
    case 'covperm': { const tier = Number(el.dataset.p); await charterOp('perm', { perm: v, tier }, ['covperm', v, tier], 'Permission updated'); break; }
    case 'covlock': { const on = el.dataset.off ? false : (el as HTMLInputElement).checked; await charterOp('lock', { lock: v, on }, ['covlock', v, on], on ? 'Locked' : 'Unlocked'); break; }
    case 'covtitles': { const d = charterDraft(); await charterOp('titles', { titles: d.titles }, ['covtitles', d.titles], 'Tier titles saved'); ui.covDraft = null; break; }
    case 'covnotice': { const t = charterDraft().notice ?? charterOf(state, ui)?.order.notice?.text ?? ''; await charterOp('notice', { text: t }, ['covnotice', t], t.trim() ? 'Announcement pinned' : 'Announcement taken down'); ui.covDraft = null; break; }
    case 'covnoticeclear': await charterOp('notice', { text: '' }, ['covnotice', ''], 'Announcement taken down'); ui.covDraft = null; break;
    case 'covtitlesreset': charterDraft().titles = O.DEFAULT_TITLES.map((t) => [t[0], t[1]] as [string, string]); break;
    case 'covrename': { const d = charterDraft(); await charterOp('rename', { name: d.name, tag: d.tag }, ['covrename', d.name, d.tag], 'Covenant renamed'); ui.covDraft = null; break; }
    case 'covdisband': if (confirm('Disband the Covenant? Every member is released and its name is freed.') && confirm('This cannot be undone. Disband now?')) await charterOp('disband', {}, ['covdisband'], 'Covenant disbanded'); break;
    case 'chatblock': if (confirm('Block this player? You will no longer see their messages.')) { await exec('block', v); toast('Player blocked'); void loadChat(); } break;
    // ---- Commander Profile, cosmetics, owner tools, Guard Fleets ----
    case 'profile': ui.forms.rename = ''; ui.forms.domeName = ''; if (ui.net && gameServer) ui.net.userId = gameServer.userId; ui.modal = null; ui.sheet = false; ui.eng = null; ui.fleet = null; ui.tab = 'commander'; forgetPaneScroll(); break;
    case 'cmdtab': ui.cmdTab = v as NonNullable<UiState['cmdTab']>; forgetPaneScroll(); if (v === 'boards') void refreshBoard(); break;
    case 'cmdrig': ui.tab = 'commander'; ui.cmdTab = 'rig'; (xpUi().ops.rig ??= newRigUi()).sel = v as RigSlot; forgetPaneScroll(); break;
    case 'domename': { const r = await exec('domename', ui.forms.domeName || state.domeName); result(r, `Dome renamed: ${state.domeName}`); if (r.ok) ui.forms.domeName = ''; break; }
    case 'badgeequip': result(await exec('badgeequip', v), 'Nameplate frame equipped'); break;
    case 'badgeunlock': result(await exec('badgeunlock', v), 'Nameplate frame unlocked'); break;
    case 'skinunlock': result(await exec('skinunlock', v), 'Dome skin unlocked'); break;
    // Seven quick taps on the crest ask for the owner key. Nothing happens in a build made without one.
    // Online the owner flag comes only from the game server (OWNER_USER_IDS): there is no secret trigger to find.
    case 'profcrest': if (!ui.net && !enforcerAvailable(state) && secretTriggerEnabled() && crestTaps(Date.now())) { ui.forms.devKey = ''; ui.modal = { kind: 'enforcerkey' }; } else return; break;
    case 'enforcerkey': {
      const good = await checkDevKey(ui.forms.devKey);
      ui.forms.devKey = '';
      if (!good) { toast('That key does not match', true); ui.modal = null; break; }
      unlockOwner(state); openEnforcer();
      break;
    }
    case 'enforceropen': if (enforcerAvailable(state)) { if (IS_DEV_BUILD) unlockOwner(state); openEnforcer(); } break;
    case 'enforcerlock': lockOwner(state); ui.modal = null; toast('Owner tools locked'); break;
    case 'enforcer': { const r = await exec('enforcer', v); result(r, r.name ?? 'Done'); break; }
    case 'metricsopen': {
      if (!sync) { ui.modal = { kind: 'metrics', report: null, error: 'These numbers come from the game server: this build is running offline.' }; break; }
      ui.modal = { kind: 'metrics', report: null }; render();
      try { const report = await sync.call<import('./ui/types').MetricsView>('ad_metrics'); if (ui.modal?.kind === 'metrics') ui.modal = { kind: 'metrics', report }; }
      catch (e) { if (ui.modal?.kind === 'metrics') ui.modal = { kind: 'metrics', report: null, error: e instanceof Error ? e.message : 'Could not load the report' }; }
      break;
    }
    case 'guard': case 'strike': {
      const [q, hs] = fleetArgs();
      const r = await exec(act, v, q, hs);
      result(r, act === 'guard' ? 'Picket Fleet dispatched' : 'Strike fleet launched');
      if (r.ok) ui.marchHeroes = [];
      break;
    }
    // Account recovery: show or make this account's code, or bring another account onto this device.
    case 'recovery': {
      if (!gameServer) break;
      ui.modal = { kind: 'recovery' }; render();
      try { const code = await gameServer.recoveryCode(); if (ui.modal?.kind === 'recovery') ui.modal = { kind: 'recovery', code }; }
      catch (e) { if (ui.modal?.kind === 'recovery') ui.modal = { kind: 'recovery', err: (e as Error).message }; }
      break;
    }
    case 'recnew': {
      if (!gameServer || ui.modal?.kind !== 'recovery' || ui.modal.busy) break;
      const had = ui.modal.code;
      if (had && !confirm('Replace your recovery code? The old code will stop working.')) return;
      ui.modal = { kind: 'recovery', code: had, busy: true }; render();
      try { const code = await gameServer.createRecoveryCode(); if (ui.modal?.kind === 'recovery') ui.modal = { kind: 'recovery', code }; toast('Recovery code saved'); }
      catch (e) { if (ui.modal?.kind === 'recovery') ui.modal = { kind: 'recovery', code: had, err: (e as Error).message }; }
      break;
    }
    case 'reccopy': {
      if (ui.modal?.kind !== 'recovery' || !ui.modal.code) break;
      try { await navigator.clipboard.writeText(ui.modal.code); toast('Recovery code copied'); } catch { toast('Copy failed. Write the code down instead.', true); }
      return;
    }
    case 'delacct': ui.forms.delConfirm = ''; ui.modal = { kind: 'deleteacct' }; break;
    case 'delacctgo': {
      if (!gameServer || !sync || ui.modal?.kind !== 'deleteacct' || ui.modal.busy) break;
      if (ui.forms.delConfirm.trim().toUpperCase() !== DELETE_WORD) { ui.modal = { kind: 'deleteacct', err: `Type ${DELETE_WORD} to confirm.` }; break; }
      ui.modal = { kind: 'deleteacct', busy: true }; render();
      try {
        await sync.settle();
        await sync.call('ad_delete_account', { confirm: DELETE_WORD });
        // This device starts over with a new commander.
        forgetDevice();
        try { if (SAVE_KEY) localStorage.removeItem(SAVE_KEY); } catch { /* nothing cached */ }
        toast('Account deleted');
        location.reload();
        return;
      } catch (e) { if (ui.modal?.kind === 'deleteacct') ui.modal = { kind: 'deleteacct', err: (e as Error).message }; }
      break;
    }
    case 'recrestore': {
      if (!gameServer || ui.modal?.kind !== 'recovery' || ui.modal.busy) break;
      const keep = ui.modal.code;
      if (!confirm('Switch this device to the recovered account?')) return;
      ui.modal = { kind: 'recovery', code: keep, busy: true }; render();
      try {
        // Anything still queued belongs to the account this device is leaving.
        await sync?.settle();
        await gameServer.restore(ui.forms.recover);
        ui.forms.recover = '';
        toast('Account restored');
        // A clean reload loads the recovered account from the server.
        location.reload();
        return;
      } catch (e) { if (ui.modal?.kind === 'recovery') ui.modal = { kind: 'recovery', code: keep, err: (e as Error).message }; }
      break;
    }
    case 'rename': { const r = await exec('rename', ui.forms.rename || state.commander); result(r, `You are now ${state.commander}`); if (r.ok) ui.forms.rename = ''; break; }
    // Random Teleport: the item jumps the dome to random clear seabed; the new water is lit on arrival.
    case 'relocate': {
      if (!confirm('Use 1 Random Teleport? Your dome jumps to random clear seabed.')) return;
      const r = await exec('relocate');
      result(r, 'Random Teleport complete');
      if (r.ok) arrived();
      break;
    }
    // Exact Teleport: relocation preview mode on or off, buying an item, and the jump itself.
    case 'tpmode': {
      ui.relocating = v === '1';
      if (ui.relocating) { ui.selectedTile = null; ui.mapPanel = null; ui.tab = 'map'; toast('Tap the seabed to place your dome'); }
      else if (ui.selectedTile?.startsWith('spot:')) ui.selectedTile = null;
      break;
    }
    case 'tpbuy': { const r = await exec('tpbuy', v); result(r, `${r.name ?? 'Teleport'} added to your inventory`); break; }
    case 'teleport': {
      const [X, Y] = v.split(',').map(Number);
      const r = await exec('teleport', X, Y);
      result(r, `Dome teleported to (${X}, ${Y})${r.name ? ` · ${r.name}` : ''}`);
      if (r.ok) arrived();
      break;
    }
    case 'tribute': result(await exec('tribute'), 'Citadel Tribute collected'); break;
    case 'gocitadel': { ui.modal = null; ui.tab = 'map'; ui.mapPanel = null; ui.selectedTile = citadelTile(state)?.id ?? null; withSea((M) => M.locateCoord(GRID / 2, GRID / 2)); break; }
    case 'jumphome': { ui.selectedTile = null; const h = tilePos(homeTile(state.world)), c = toCoord(h.x, h.y); withSea((M) => M.locateCoord(c.X, c.Y, false)); break; }
    case 'marchclear': for (const c of TROOP_CLASSES) ui.march[c] = 0; break;
    case 'marchstep': { const c = v as TroopClass; ui.march[c] = Math.max(0, Math.min(state.troops[c] ?? 0, (ui.march[c] ?? 0) + Number(el.dataset.p ?? 0))); break; }
    case 'marchequal': {
      if (!ui.marchHeroes.length) ui.marchHeroes = A.bestHeroes(state, 3);
      const heroes = fleetHeroes(state, ui.marchHeroes), need = v === 'rally' ? 1 : 0;
      Object.assign(ui.march, equalSquad(state, A.marchCapacity(state, heroes, { ironclad: 0, rifleman: 0, sapper: 0, rally: need }), need));
      break;
    }
    case 'a11ytext': setA11y({ text: v as TextSize }); break;
    case 'packclear': ui.packQuery = ''; break;
    case 'formsave': { const r = await exec('formsave', Number(v), [...ui.marchHeroes], { ...clampSquad(state, ui.march) }); result(r, `Saved as formation F${Number(v) + 1}`); break; }
    case 'formload': {
      // Load a saved formation, clamped to the subs in port and the heroes not at sea.
      const f = state.formations?.[Number(v)]; if (!f) break;
      ui.marchHeroes = f.heroes.filter((h) => (state.heroes[h]?.stars ?? 0) > 0);
      ui.march = { ...clampSquad(state, f.squad) };
      toast(`Formation F${Number(v) + 1} loaded`);
      break;
    }
    case 'marchauto': {
      ui.marchHeroes = A.bestHeroes(state, 3);
      const rallyNeed = v === 'rally' && state.troops.rally > 0 ? 1 : 0;
      const base = { ironclad: 0, rifleman: 0, sapper: 0, rally: rallyNeed } as typeof ui.march;
      const cap = A.marchCapacity(state, ui.marchHeroes, base);
      const total = TROOP_CLASSES.reduce((a, c) => a + state.troops[c] - (c === 'rally' ? rallyNeed : 0), 0) || 1;
      const room = Math.max(0, Math.min(cap - rallyNeed, total));
      for (const c of TROOP_CLASSES) ui.march[c] = (c === 'rally' ? rallyNeed : 0) + Math.floor(((state.troops[c] - (c === 'rally' ? rallyNeed : 0)) / total) * room);
      break;
    }
  }
  advance(state, state.now);
  persist();
  render();
}

app.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement | HTMLSelectElement;
  const kind = el.dataset.input;
  if (!kind) return;
  if (kind === 'train') ui.trainCount[el.dataset.v!] = Number(el.value);
  if (kind === 'march') { ui.march[el.dataset.v as TroopClass] = Number(el.value); if (ui.tab === 'map') softMap = true; }
  if (kind === 'repair') ui.repairN = Number(el.value);
  if (kind === 'packn' && ui.modal?.kind === 'packitem') ui.modal.n = Number(el.value);
  if (kind === 'music') setMusic((el as HTMLInputElement).checked);
  if (kind === 'sfx') setSfx((el as HTMLInputElement).checked);
  if (kind === 'ambience') setAmbience((el as HTMLInputElement).checked);
  if (kind === 'a11ymotion') setA11y({ motion: (el as HTMLInputElement).checked });
  if (kind === 'a11ycontrast') setA11y({ contrast: (el as HTMLInputElement).checked });
  if (kind === 'musicvol') setMusicVolume(Number((el as HTMLInputElement).value) / 100);
  if (kind === 'ambvol') setAmbienceVolume(Number((el as HTMLInputElement).value) / 100);
  if (kind === 'fxvol') { setEffectsVolume(Number((el as HTMLInputElement).value) / 100); playUi('tap'); }
  if (kind.startsWith('push-')) setPushPref(kind.slice(5) as PushCategory, (el as HTMLInputElement).checked);
  if (kind === 'haptics') { setHaptics((el as HTMLInputElement).checked); vibrate(HAPTIC.tap); }
  if (kind === 'notify') void enableNotifications((el as HTMLInputElement).checked).then((on) => { (el as HTMLInputElement).checked = on; if (!on) toast('Notifications are blocked in this browser', true); });
  if (kind === 'lang') { setLang(el.value as Lang); render(); }
  if (kind === 'f-rename') ui.forms.rename = el.value;
  if (kind === 'f-domeName') ui.forms.domeName = el.value;
  if (kind === 'f-devKey') ui.forms.devKey = el.value;
  if (kind === 'f-recover') ui.forms.recover = el.value;
  if (kind === 'f-delconfirm') ui.forms.delConfirm = el.value;
  if (kind === 'f-covname') ui.forms.covName = el.value;
  if (kind === 'f-covtag') ui.forms.covTag = el.value.toUpperCase();
  if (kind === 'f-chat') ui.forms.chat = el.value;
  if (kind === 'f-packq') { ui.packQuery = el.value.slice(0, 40); render(); return; }
  if (kind === 'avatarzoom') { setZoom(Number(el.value), app); return; }
  if (kind === 'f-ctitle') { const d = charterDraft(), i = Number(el.dataset.i), k = Number(el.dataset.k); if (d.titles[i]) d.titles[i][k] = el.value.slice(0, O.TITLE_MAX); }
  if (kind === 'f-cname') charterDraft().name = el.value.slice(0, 24);
  if (kind === 'f-cnotice') charterDraft().notice = el.value.slice(0, O.NOTICE_MAX);
  if (kind === 'f-ctag') charterDraft().tag = el.value.toUpperCase().slice(0, 4);
  if (kind === 'f-pinlabel') ui.forms.pinLabel = el.value.slice(0, 24);
  if (kind === 'sv-import' && ui.modal?.kind === 'savecode') ui.modal.code = el.value;
  const b = el.parentElement?.querySelector('b'); if (b && (el as HTMLInputElement).type === 'range') b.textContent = el.value;
});
app.addEventListener('change', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.dataset.input === 'avatarfile') {
    const file = el.files?.[0]; el.value = '';
    if (file) void loadAvatarFile(file).then((err) => { if (err) toast(err, true); else { ui.modal = { kind: 'avatarcrop' }; render(); } });
    return;
  }
  if (el.dataset.input === 'avatarzoom') return;
  if (el.type !== 'text') render();
});
app.addEventListener('keydown', (ev) => {
  const el = ev.target as HTMLInputElement;
  if (ev.key === 'Enter' && el.dataset.input === 'f-chat') { ev.preventDefault(); void sendChat(); }
});

// Escape closes the top layer: a modal first, then an open sheet or overlay.
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  const back = app.querySelector<HTMLElement>('.modal-back');
  if (back) { back.click(); return; }
  if (ui.sheet || ui.eng || ui.fleet || ui.selectedTile || ui.mapPanel) { ui.sheet = false; ui.eng = null; ui.fleet = null; ui.selectedTile = null; ui.mapPanel = null; render(); }
});

let last = performance.now(), lastWall = Date.now(), lastSave = 0, lastRender = 0, lastChatPoll = 0, lastChatPeek = 0, lastTargetsPoll = 0;
let renderOwed = false;
function loop(now: number) {
  // A long gap means the tab was hidden or the device slept (frames stop while hidden): catch the game up by the
  // real time away, as a fresh launch does. Ordinary frames stay capped and follow the dev clock speed.
  const wall = Date.now(), away = wall - lastWall;
  lastWall = wall;
  const step = away > 5000 ? away : Math.min(5000, now - last) * ui.timeScale;
  last = now;
  const prev = state.marches.map((m) => m.id + m.resolved).join() + state.popups.queue.length + state.log.length;
  const events = advance(state, state.now + step);
  // Offline: mail the Trench Directive's finished days and cycles against the rival field (online the server does).
  if (!gameServer) { const dr = Dr.directive(state); if (dr.owedDays.length || dr.owedCycles.length) void exec('dirsettle'); }
  // On the Trench Map other commanders' domes matter: sync every 15 s there (a socket push syncs at once).
  sync?.tick(Date.now(), ui.tab === 'map' ? 15_000 : 60_000);
  // The real Covenant's help board: refreshed every 45 s on the Dome and the Covenant screen (live hints refresh it at once).
  if (sync && (ui.tab === 'base' || ui.tab === 'covenant') && realHelp(state) && Date.now() - helpPolledAt > 45_000) { helpPolledAt = Date.now(); void loadHelp(); }
  if (sync && ui.tab === 'covenant' && realHelp(state) && Date.now() - ralliesPolledAt > 30_000) { ralliesPolledAt = Date.now(); void loadRallies(); }
  watchNewReports();
  // Chat: the open full chat refreshes every 5 s; the mini-chat bar peeks at all three channels every 20 s.
  const fullChat = ui.chat.open || (ui.tab === 'covenant' && (ui.covTop ?? 'chat') === 'chat');
  if (sync?.status === 'online' && fullChat && Date.now() - lastChatPoll > 5000) { lastChatPoll = Date.now(); void loadChat(); }
  if (sync?.status === 'online' && miniChatShown(state, ui) && Date.now() - lastChatPeek > 20000) { lastChatPeek = Date.now(); void peekChat(); }
  if (sync?.status === 'online' && ui.tab === 'raids' && Date.now() - lastTargetsPoll > 30000) { lastTargetsPoll = Date.now(); void loadTargets(); }
  const changed = prev !== state.marches.map((m) => m.id + m.resolved).join() + state.popups.queue.length + state.log.length;
  const interacting = document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'SELECT';
  // A re-render rebuilds the whole Trench Map. While the player is dragging or zooming it, that is a dropped
  // frame and a flash of unpainted seabed, so the render waits for the gesture to finish.
  const mapBusy = ui.tab === 'map' && !!sea.mod?.seaMapBusy();
  if (events > 0 || changed || now - lastRender > 15000) renderOwed = true;
  if (renderOwed && !interacting && !mapBusy) { renderOwed = false; render(); lastRender = now; } else { refreshLive(); updateSonar(); }
  if (now - lastSave > 5000) { persist(); lastSave = now; }
  setTimeout(() => requestAnimationFrame(loop), 250);
}
window.addEventListener('beforeunload', persist);

// ---------------- System Back (Android back button / browser back) ----------------
// One spare history entry sits above the page. Back pops it; the game then closes whatever is on top, or steps
// back a tab, and puts the spare entry back. Only at the root with nothing open does Back leave the app, and
// then only on a second press.
const tabTrail: Tab[] = [];
let trailTab: Tab = ui.tab, steppingBack = false, exitArmed = 0;
/** Remember the tabs visited, so Back can retrace them. Called on every render. */
function trackTab() {
  if (ui.tab === trailTab) return;
  if (!steppingBack && tabTrail[tabTrail.length - 1] !== trailTab) { tabTrail.push(trailTab); if (tabTrail.length > 12) tabTrail.shift(); }
  trailTab = ui.tab;
}
const pressAct = (act: string, v = '') => { const b = document.createElement('button'); b.hidden = true; b.dataset.act = act; b.dataset.v = v; app.appendChild(b); b.click(); b.remove(); };
/** Undo one step of navigation. False when the game is at its root view with nothing open. */
function goBack(): boolean {
  if (battleOpen()) { closeBattle(); return true; }
  if (ui.modal) { pressAct('closemodal'); return true; }
  if (ui.tab === 'map' && sea.mod?.closeJump()) return true;
  if (ui.queuesOpen) { ui.queuesOpen = false; render(); return true; }
  if (ui.motdOpen) { ui.motdOpen = false; render(); return true; }
  if (ui.eng?.node) { ui.eng = { ...ui.eng, node: null }; render(); return true; }
  if (ui.eng) { ui.eng = null; render(); return true; }
  if (ui.fleet) { ui.fleet = null; render(); return true; }
  if (ui.tab === 'map' && (ui.selectedTile || ui.mapPanel || ui.relocating || ui.terrPlace)) { ui.selectedTile = null; ui.mapPanel = null; ui.relocating = false; ui.terrPlace = null; render(); return true; }
  if (ui.tab === 'base' && ui.sheet) { ui.sheet = false; render(); return true; }
  if (ui.tab === 'heroes' && ui.heroDetail) { ui.heroDetail = false; render(); return true; }
  // Back never replays the whole visit history. A sub-screen (Store, Raids, Sublevel…) steps once to the dock
  // screen it was opened from; everything else goes to the Dominion, and from there Back offers to exit.
  const prev = tabTrail.pop();
  tabTrail.length = 0;
  if (prev && prev !== ui.tab && prev !== 'base' && !DOCK_TABS.includes(ui.tab) && DOCK_TABS.includes(prev)) { steppingBack = true; try { pressAct('tab', prev); } finally { steppingBack = false; } return true; }
  if (ui.tab !== 'base') { steppingBack = true; try { pressAct('tab', 'base'); } finally { steppingBack = false; } return true; }
  return false;
}
const armBack = () => { try { if (!history.state?.adBack) history.pushState({ adBack: true }, ''); } catch { /* history unavailable */ } };
armBack();
window.addEventListener('popstate', () => {
  if (goBack()) { armBack(); return; }
  // Root view, nothing open: a second Back within a moment leaves; otherwise the guard comes back.
  toast('Press Back again to exit');
  clearTimeout(exitArmed);
  exitArmed = window.setTimeout(armBack, 2500);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && boot?.classList.contains('out') !== false) checkWelcome(); persist(); scheduleNotifications(state, 0); if (!document.hidden) { nextQueuedBattle(); requestAnimationFrame(() => render()); } });
// The city's zoom floor depends on the screen's size: fit it again when the size changes (rotation, split screen).
window.addEventListener('resize', () => { const city = app.querySelector<HTMLElement>('.city'); if (city) applyCityZoom(city); });

// A picture that cannot load (offline, before it was ever cached) becomes a neutral placeholder tile, not a broken-image icon.
const IMG_FALLBACK = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0d2331"/><path d="M14 44l12-14 9 10 6-7 9 11z" fill="#1d4a5f"/><circle cx="43" cy="22" r="5" fill="#1d4a5f"/></svg>')}`;
document.addEventListener('error', (e) => {
  const img = e.target as HTMLImageElement;
  if (img?.tagName !== 'IMG' || img.dataset.fallback) return;
  // Sprites walk their own chain (.webp, then a dropped-in .png, then hidden: installSpriteFallback in ui/html.ts,
  // which runs first); swapping in the placeholder here would cut that chain short.
  if (img.dataset.fbTried !== undefined) return;
  img.dataset.fallback = '1';
  // A missing sharp seabed tile just leaves the low-detail seabed under it showing.
  if (/\/terrain\//.test(img.src)) { img.style.visibility = 'hidden'; return; }
  img.classList.add('img-missing'); img.src = IMG_FALLBACK;
}, true);

// ---------------- The loading screen (index.html #boot) ----------------
// It stays up while the game loads and connects to the server, then asks for one tap. Browsers only allow sound after
// a tap, so that tap is what starts the music, at the moment the game appears. A tap made while it was still loading
// already started the music, so then it simply fades away. Dev builds with ?dev skip it.
const BOOT_MAX_MS = 9000, BOOT_MUSIC_WAIT_MS = 3000;
const boot = document.getElementById('boot');
let bootTapped = false;
function bootDone() {
  if (!boot?.isConnected || boot.classList.contains('out')) return;
  boot.classList.add('out');
  setTimeout(() => boot.remove(), 450);
  void checkResupply().then(checkWelcome);
}
/** Opening the game is activity: a return after 24 hours away packs the Re-Supply Crate, shown at once. */
async function checkResupply() {
  await exec('resupplycheck');
  if (state.resupply && state.introSeen && !ui.modal) { ui.modal = { kind: 'resupply' }; render(); }
}
/** The game is up: ask for the tap once the music is downloaded too, or after a short wait for it (it can stream). */
function gameLoaded() {
  void Promise.race([musicLoaded, new Promise((r) => setTimeout(r, BOOT_MUSIC_WAIT_MS))]).then(bootReady);
}
function bootReady() {
  if (!boot?.isConnected || boot.classList.contains('ready')) return;
  if (bootTapped || ui.dev) { bootDone(); return; }
  boot.classList.add('ready');
  const msg = boot.querySelector('small'); if (msg) msg.textContent = 'Tap anywhere to dive in';
}
if (boot) {
  // The tap itself unlocks audio (platform/audio.ts listens for the first tap anywhere, before this runs).
  const tap = (ev: Event) => { ev.preventDefault(); unlockAudio(); bootTapped = true; if (boot.classList.contains('ready')) bootDone(); };
  boot.addEventListener('pointerdown', tap);
  window.addEventListener('keydown', (ev) => { if (boot.isConnected && !boot.classList.contains('out')) tap(ev); }, { capture: true });
  if (ui.dev) bootDone();
}

// PWA: offline shell + install prompt (production only, so dev reloads stay fresh).
let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e as typeof installPrompt; });
if (import.meta.env.PROD && !isNativeApp() && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* non-fatal */ });
// Fetch the Trench Map's code once the first screen is up, so opening the map later does not wait on the network.
// The other screens and the Store follow the same way; a screen opened before its code lands shows a loading panel.
onLazyReady(render);
const warm = () => { void loadSea().catch(() => undefined); void loadLazy('screens'); void loadLazy('store'); };
if (ui.tab === 'map') void loadSea();
if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 4000 }); else setTimeout(warm, 1500);
probeArt(render);
probeFreighterArt(render);
render();
const musicLoaded = preloadMusic(); // download the theme while the loading screen is up, so the tap that dismisses it starts the music at once
requestAnimationFrame(loop);
startSkinFx(); // animated dome skins (ui/skinfx.ts): sleeps while none are on screen
startCoreFx();
void loadLiveOps(state).then((ok) => { if (ok) render(); });
if (sync && gameServer) listenForMoves(gameServer, (m) => { sync.poke(); if (ui.tab === 'map' && !m.renamed) toast(`${m.tag ? `[${m.tag}] ` : ''}${m.name} teleported to (${m.to.X}, ${m.to.Y})`); }, (h) => {
  // Live hints from the Trench: Covenant chat, Covenant activity, an incoming raid, a rally mustering.
  if (h.code === LIVE.COV_CHAT) { if (ui.chat.channel === 'pact' || ui.tab === 'covenant') void loadChat(); else render(); return; }
  if (h.code === LIVE.RAID_INCOMING) { sync.poke(); toast(`⚠ Incoming hostile fleet${h.content.from ? ` from ${h.content.tag ? `[${String(h.content.tag)}] ` : ''}${String(h.content.from)}` : ''}!`, true); playSonarPing(true); return; }
  // A rally mustering, a member joining, or the shared battle fought (every participant's save changed: sync).
  if (h.code === LIVE.RALLY) { toast(`📯 ${String(h.content.text ?? 'A Covenant rally is mustering')}`); void loadChat(); void loadRallies(); if (h.content.kind === 'rallydone') sync.poke(); return; }
  // Covenant Help: a member asked (refresh the board), or someone helped you (your timer moved: sync).
  if (h.code === LIVE.COV_EVENT && h.content.kind === 'help') { void loadHelp(); return; }
  if (h.code === LIVE.COV_EVENT && (h.content.kind === 'wrath' || h.content.kind === 'wrathpaid')) { toast(String(h.content.text ?? '🐙 Wrath of the Kraken')); sync.poke(); return; }
  if (h.code === LIVE.COV_EVENT && h.content.kind === 'notice') { toast(String(h.content.text ?? '📌 New Covenant announcement')); void loadCovenants(); return; }
  if (h.code === LIVE.COV_EVENT && h.content.kind === 'doctrine') { toast(`📜 ${String(h.content.text ?? 'A Covenant Doctrine was upgraded')}`); sync.poke(); return; }
  if (h.code === LIVE.COV_EVENT && h.content.kind === 'helped') { toast(`🤝 ${String(h.content.text ?? 'A Covenant member helped you')}`); sync.poke(); return; }
  sync.poke();
}, (open) => setLink(open));
if (sync) void sync.start().then((ok) => {
  if (ok && isNativeApp()) void registerPush((id, p) => net(id, p));
  if (ok && !state.introSeen) ui.modal = { kind: 'intro' };
  render();
}).finally(gameLoaded);
/** Android Back: close the top layer (pop-up, drawer, sheet, panel), else step back to the Dome; at the Dome, double-tap exits. */
handleBackButton(() => {
  if (ui.modal) { pressAct('closemodal', ''); return true; }
  if (ui.chat.open) { ui.chat.open = false; render(); return true; }
  if (ui.queuesOpen || ui.sheet || ui.motdOpen || ui.mapPanel) { ui.queuesOpen = false; ui.sheet = false; ui.motdOpen = false; ui.mapPanel = null; render(); return true; }
  if (ui.eng || ui.fleet) { ui.eng = null; ui.fleet = null; render(); return true; }
  if (ui.tab === 'map' && ui.selectedTile) { ui.selectedTile = null; render(); return true; }
  if (ui.heroDetail) { ui.heroDetail = false; render(); return true; }
  if (ui.tab !== 'base') { pressAct('tab', 'base'); return true; }
  return false;
}, (t) => toast(t));
if (sync && isNativeApp()) startNativeStore();
// The web game sells through Stripe Checkout; coming back from it, the server checks the session and delivers.
else if (sync) {
  shop.useProvider(new StripeProvider((id, p) => net(id, p)));
  const back = stripeReturn();
  if (back) {
    clearStripeReturn();
    if (back === 'cancel') toast('Checkout cancelled: nothing was charged');
    else void sync.purchase(back.ref, 'stripe', back.session).then((r) => { if (r.ok) toast(`${r.name ?? 'Purchase'} delivered. Thank you, Commander!`); else if (r.reason === 'pending') toast('Payment pending: your pack arrives as soon as the card clears.'); else toast(r.reason ?? 'Purchase not delivered', true); render(); });
  }
}
else requestAnimationFrame(gameLoaded);
// Never hold the player on the loading screen: past this the game shows its own connection status.
setTimeout(bootReady, BOOT_MAX_MS);

if (DEV_TOOLS) (window as unknown as { ad: unknown }).ad = { music: musicDebug,
  get state() { return state; }, set state(s: GameState) { state = s; },
  render, ui, toast, exec: (t: string, ...a: unknown[]) => exec(t, ...a).then((r) => { render(); return r; }), reset() { state = newGame(); render(); },
};
