import './ui/styles.css';
import type { BuildingId } from './data/buildings';
import { PLOT_BY_ID } from './data/dome';
import type { GearSlot } from './data/heroes';
import { TROOP_CLASSES, type TroopClass } from './data/troops';
import * as A from './core/actions';
import { armyPower } from './core/combat';
import { expeditionStage } from './data/content';
import { fmtNum, fmtTime } from './core/format';
import { isRecruited, levelUp, recruit, skillUp, starUp, starUpCost, upgradeGear } from './core/heroes';
import * as P from './core/progress';
import * as V from './core/pvp';
import { play, setAudio, unlockAudio, type Sfx } from './platform/audio';
import { enableNotifications, schedule as scheduleNotifications } from './platform/notify';
import { setLang, type Lang } from './platform/i18n';
import { claimMail, loadLiveOps, pendingMail } from './platform/liveops';
import { browserStore, load, save } from './core/save';
import { newGame, type GameState } from './core/state';
import { advance } from './core/tick';
import type { StoreCategory } from './monetization/catalog';
import type { EventId } from './data/content';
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
let state: GameState = (params.has('fresh') ? null : load(store)) ?? newGame();
const WALL_KEY = 'abysmal-dominion.wall';
P.registerPowerFn(A.totalPower);

try {
  const lastWall = Number(store?.get(WALL_KEY) ?? 0);
  if (lastWall && Date.now() > lastWall) advance(state, state.now + (Date.now() - lastWall));
} catch { /* ignore */ }

const shop = new StoreService();
shop.onEvent((e) => { if (import.meta.env.DEV) console.debug('[store]', e); });

const ui: UiState = {
  tab: (params.get('tab') as Tab) ?? 'base', selectedPlot: 'p_obelisk', selectedTile: null, selectedHero: 'brack', storeCat: 'all',
  march: { ironclad: 20, rifleman: 15, sapper: 10 }, marchHero: '', selectedTarget: null, trainCount: { ironclad: 10, rifleman: 10, sapper: 10 }, board: 'power',
  modal: null, timeScale: DEV_TOOLS ? Number(params.get('speed') ?? 1) || 1 : 1, dev: DEV_TOOLS && params.has('dev'),
};

if (!state.introSeen) { ui.modal = { kind: 'intro' }; state.introSeen = true; }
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
const result = (r: A.ActionResult, okMsg?: string) => { if (!r.ok) toast(r.reason, true); else if (okMsg) toast(okMsg); };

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
  save(store, state);
  try { store?.set(WALL_KEY, String(Date.now())); } catch { /* ignore */ }
}

function launch(target: { type: 'beast' | 'tile'; id: string }) {
  const before = state.marches.length;
  result(A.sendMarch(state, target, clampSquad(state, ui.march), ui.marchHero || null));
  if (state.marches.length > before) { toast('March launched'); ui.marchHero = ''; }
}
const battle = (r: A.ActionResult & { won?: boolean }) => { if (!r.ok) toast(r.reason, true); else { ui.modal = { kind: 'report' }; play(r.won ? 'win' : 'lose'); } };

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
    case 'tab': ui.tab = v as Tab; window.scrollTo(0, 0); break;
    case 'timescale': if (ui.dev) ui.timeScale = Number(v); break;
    case 'skip': if (ui.dev) { advance(state, state.now + Number(v) * 1000); toast('Advanced the clock by 1 hour'); } break;
    case 'selplot': ui.selectedPlot = v; break;
    case 'selplotgo': ui.tab = 'base'; if (PLOT_BY_ID[v]) ui.selectedPlot = v; break;
    case 'build': result(A.startBuild(state, v)); break;
    case 'buildnew': result(A.startBuild(state, v, el.dataset.b as BuildingId)); break;
    case 'preview': ui.modal = { kind: 'preview' }; break;
    case 'settings': ui.modal = { kind: 'settings', canInstall: !!installPrompt }; break;
    case 'install': if (installPrompt) { void installPrompt.prompt(); installPrompt = null; ui.modal = null; } break;
    case 'closemodal': ui.modal = null; break;
    case 'closemodal-selob': ui.modal = null; ui.tab = 'base'; ui.selectedPlot = 'p_obelisk'; break;
    case 'openoffer': ui.modal = { kind: 'offer', id: v }; break;
    case 'odds': ui.modal = { kind: 'odds' }; break;
    case 'research': result(A.startResearch(state, v)); break;
    case 'train': result(A.startTraining(state, v as TroopClass, ui.trainCount[v] ?? 10)); break;
    case 'heal': result(A.healWounded(state)); break;
    case 'speedup': result(A.useSpeedup(state, v, Number(el.dataset.min))); advance(state, state.now + 1); break;
    case 'gemfinish': result(A.finishWithGems(state, v)); advance(state, state.now + 1); break;
    case 'freefinish': result(A.freeFinish(state, v)); advance(state, state.now + 1); break;
    case 'help': result(A.requestHelp(state, v), 'Alliance help requested'); break;
    case 'gotostore': ui.tab = 'store'; ui.storeCat = v as StoreCategory; break;
    case 'storecat': ui.storeCat = v as StoreCategory | 'all'; break;
    case 'buy': { const r = await shop.purchase(state, v); if (r.ok) play('coin'); toast(r.ok ? `Purchased: ${r.name}` : `Purchase failed: ${r.reason.replace(/_/g, ' ')}`, !r.ok); break; }
    case 'buyoffer': { const r = await shop.purchaseOffer(state, v); if (r.ok) play('coin'); toast(r.ok ? `Purchased: ${r.name}` : `Purchase failed: ${r.reason.replace(/_/g, ' ')}`, !r.ok); if (r.ok) ui.modal = null; break; }
    case 'claimcard': result(A.claimCard(state, v as 'basic' | 'elite'), 'Supply card claimed'); break;
    case 'passclaim': result(A.claimPassReward(state, Number(v), el.dataset.track as 'free' | 'premium'), 'Reward claimed'); break;
    case 'equipskin': result(A.equipSkin(state, v), 'Dome skin equipped'); break;
    case 'selhero': ui.selectedHero = v; break;
    case 'recruit': {
      const n = Number(el.dataset.n ?? 1), results = [];
      for (let i = 0; i < n; i++) { const r = recruit(state, v as 'silver' | 'gold'); if (!r) break; results.push({ name: r.hero.name, rarity: r.rarity, dup: r.duplicate, shards: r.shards, pity: r.pity, sprite: r.hero.sprite }); }
      if (results.length) { ui.modal = { kind: 'recruit', results }; play(results.some((x) => x.rarity === 'mythic') ? 'sparkle' : 'claim'); }
      break;
    }
    case 'beaconfree': if (P.claimBeaconFree(state)) toast('Free Silver Key claimed'); break;
    case 'herostar': if (!starUp(state, v)) toast('Not enough shards', true); break;
    case 'herolevel': if (!levelUp(state, v)) toast('Cannot level up', true); break;
    case 'skillup': if (!skillUp(state, v, Number(el.dataset.i) as 0 | 1)) toast('Cannot upgrade skill', true); break;
    case 'gear': { const r = upgradeGear(state, v, el.dataset.slot as GearSlot); toast(r ? `Gear ${r}` : 'Not enough materials', !r); break; }
    case 'claimquest': if (P.claimQuest(state, v)) toast('Quest reward claimed'); break;
    case 'chapterchest': if (P.claimChapterChest(state)) toast('Chapter chest opened!'); break;
    case 'claimmail': if (claimMail(state, v)) toast('Mail claimed'); break;
    case 'claimdaily': P.claimDaily(state, v); break;
    case 'dailymilestone': if (P.claimDailyMilestone(state, Number(v))) toast('Activity chest opened'); break;
    case 'claimlogin': { const g = P.claimLogin(state); if (g) toast(`Login reward claimed — Day ${state.login.streak}`); break; }
    case 'supply': if (P.claimSupplyChest(state)) toast('Supply drop opened'); break;
    case 'eventclaim': if (P.claimEventTier(state, v as EventId, Number(el.dataset.i))) toast('Event reward claimed'); break;
    case 'bounty': battle(A.doBounty(state, v)); break;
    case 'expfight': battle(A.expeditionBattle(state)); break;
    case 'claimidle': { A.claimIdle(state); toast('Idle loot collected'); break; }
    case 'arena': battle(A.arenaFight(state, Number(v))); break;
    case 'board': ui.board = v as Board; break;
    case 'seltile': ui.selectedTile = v; break;
    case 'beast': launch({ type: 'beast', id: v }); break;
    case 'attacktile': launch({ type: 'tile', id: v }); break;
    case 'seltarget': ui.selectedTarget = v; break;
    case 'scout': result(V.scout(state, v), 'Scout report in'); break;
    case 'raid': { const r = V.launchRaid(state, v, clampSquad(state, ui.march), ui.marchHero || null); result(r, 'Raid launched'); if (r.ok) ui.marchHero = ''; break; }
    case 'relocate': result(V.relocate(state, v || undefined), 'Dome relocated'); break;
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

if (DEV_TOOLS) (window as unknown as { ad: unknown }).ad = {
  get state() { return state; }, set state(s: GameState) { state = s; },
  render, ui, reset() { state = newGame(); render(); },
};
