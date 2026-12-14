/**
 * Local "come back" notifications for the timers that drive return sessions.
 * Web limitation: these fire only while the tab or installed PWA is alive (background tabs included).
 * Server push (Web Push / APNs / FCM) needs the backend from issue #2; `upcoming()` is the payload it would send.
 */
import { BUILDINGS } from '../data/buildings';
import { CHARGE_REGEN_SEC, chargeCap, nextSurgeStart } from '../core/economy';
import { dayIndex, type GameState } from '../core/state';
import { salvage } from '../core/sublevel';
import { exp } from '../core/expstate';
import { inCovenant } from '../core/covenant';
import { slotsBetween, type CalKind } from '../core/calendar';
import * as Su from '../core/systems/covenantSurge';
import { BATTLE_NAME, battleWindow } from '../core/citadel';
import { nextKraken } from '../core/territory';
import { categoryOf, pushPrefs, scheduleLocal } from './push';
import { warNight } from '../core/hadal';
import { bcWindow } from '../core/blackcurrent';
import { wrathWindow } from '../core/wrath';

const EVENT_NAME: Record<CalKind, string> = { mobilization: 'Brass Tide', trench_kill: 'Trench Kill Event', throne_clash: 'Trench Conquest', storm: 'Abyssal Pressure Storm', citadel: BATTLE_NAME };
const EVENT_BODY: Record<CalKind, string> = {
  mobilization: 'Build, research and commission subs for points.', trench_kill: 'Hunt and fight for points.', throne_clash: 'Take and hold ground for points.',
  storm: 'Your Covenant\u2019s storm defense is today.', citadel: 'The Citadel battle opens at 12:00 UTC.',
};
/** Per-event reminders the player switched off (by event key: a calendar kind, 'kraken', 'hadal', 'bc', 'wrath'). */
const MUTE_KEY = 'abysmal-dominion.evmute';
export function reminderMuted(key: string): boolean { try { return (JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]') as string[]).includes(key); } catch { return false; } }
export function toggleReminder(key: string): boolean {
  let list: string[] = []; try { list = JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]'); } catch { /* fresh */ }
  const on = list.includes(key); list = on ? list.filter((k) => k !== key) : [...list, key].slice(0, 30);
  try { localStorage.setItem(MUTE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  return on; // true: the reminder is on again
}
/** Storm defense and calendar reminders: 15 minutes before the waves, when they land, and when each event opens. */
export function eventReminders(s: GameState): Reminder[] {
  return eventRemindersAll(s).filter((r) => !reminderMuted(r.key));
}
function eventRemindersAll(s: GameState): (Reminder & { key: string })[] {
  const out: (Reminder & { key: string })[] = [];
  const ev = Su.surge(s).event;
  if (ev && (inCovenant(s) || s.pact) && ev.startAt > s.now) {
    out.push({ key: 'storm', at: ev.startAt - 15 * 60_000, title: 'Storm defense in 15 minutes', body: '20 waves hit every Dome in your Covenant. Bring your crews home and reinforce a teammate.', tag: `sd-15-${ev.id}` });
    out.push({ key: 'storm', at: ev.startAt, title: 'The storm waves are here', body: 'Wave 1 of 20 is landing. Your Covenant needs you.', tag: `sd-0-${ev.id}` });
  }
  // Kraken Hunt and the Sunken Citadel battle: ten minutes' warning.
  const k = nextKraken(s.now);
  if (inCovenant(s) || s.pact) out.push({ key: 'kraken', at: k - 10 * 60_000, title: 'Kraken Hunt in 10 minutes', body: 'The Trench Kraken surfaces soon. Ready a rally with your Covenant.', tag: `kr-${k}` });
  const bw = battleWindow(s);
  if (!bw.active && bw.startAt > s.now) out.push({ key: 'citadel', at: bw.startAt - 15 * 60_000, title: 'Sunken Citadel battle in 15 minutes', body: 'The Battle Of The Abyss opens soon. Muster at the Dead Zone.', tag: `cit-${bw.startAt}` });
  for (const sl of slotsBetween(s.now, s.now + 48 * 3_600_000)) if (sl.startAt > s.now) out.push({ key: sl.kind, at: sl.startAt, title: `${EVENT_NAME[sl.kind]} has started`, body: EVENT_BODY[sl.kind], tag: `ev-${sl.kind}-${sl.weekIdx}` });
  // The newer events: Hadal War Night (Covenants), the Black Current and Wrath of the Kraken.
  const wn = warNight(s.now);
  if (s.pact && !wn.live && wn.startAt > s.now) out.push({ key: 'hadal', at: wn.startAt, title: 'Hadal War Night has begun', body: 'Register your Covenant: wars started tonight pay ×1.5.', tag: `hw-${wn.startAt}` });
  const bc = bcWindow(s.now);
  if (!bc.live && bc.startAt > s.now) out.push({ key: 'bc', at: bc.startAt, title: 'The Black Current rises', body: 'Dredge along the current for double points and +50% yield.', tag: `bc-${bc.startAt}` });
  const wr = wrathWindow(s.now);
  if ((inCovenant(s) || s.pact) && !wr.live && wr.startAt > s.now) out.push({ key: 'wrath', at: wr.startAt, title: 'Wrath of the Kraken has surfaced', body: 'Fly your sorties with your Covenant this weekend.', tag: `wr-${wr.startAt}` });
  return out;
}

const PREF_KEY = 'abysmal-dominion.notify';
let enabled = false;
try { enabled = localStorage.getItem(PREF_KEY) === '1'; } catch { /* ignore */ }
let timers: number[] = [];

export interface Reminder { at: number; title: string; body: string; tag: string }

/** The next few things worth coming back for, soonest first, without alarms (raids, surges): the Quests tab's "Coming up" list. */
export function comingUp(s: GameState, n = 3): Reminder[] {
  const skip = new Set(['raid', 'surge', 'stamina']);
  const seen = new Set<string>();
  return upcoming(s).filter((r) => r.at > s.now && !skip.has(r.tag) && !r.tag.startsWith('sd-15') && !seen.has(r.title) && !!seen.add(r.title)).slice(0, n)
    .map((r) => ({ ...r, title: r.title.replace(' has started', ' starts').replace('The storm waves are here', 'Storm defense') }));
}
/** The reminders a player cares about, soonest first. */
export function upcoming(s: GameState): Reminder[] {
  const out: Reminder[] = [];
  for (const q of s.queues.build) out.push({ at: q.endAt, title: 'Construction complete', body: `${BUILDINGS[q.building!].name} reached Lv ${q.amount}.`, tag: `b-${q.id}` });
  if (s.queues.research) out.push({ at: s.queues.research.endAt, title: 'Trench Engineering complete', body: 'The Naval Academy finished a project.', tag: 'research' });
  if (s.queues.train) out.push({ at: s.queues.train.endAt, title: 'Troops ready', body: `${s.queues.train.amount} troops reported from the Drydock.`, tag: 'train' });
  if (s.queues.repair) out.push({ at: s.queues.repair.endAt, title: 'Repairs complete', body: `${s.queues.repair.amount} subs are back in service.`, tag: 'repair' });
  const missing = chargeCap(s) - s.charge;
  if (missing > 0) out.push({ at: s.now + missing * CHARGE_REGEN_SEC * 1000, title: 'Oxygen full', body: 'Your Oxygen tanks are full. Leviathans await.', tag: 'stamina' });
  out.push({ at: nextSurgeStart(s) - 20 * 60_000, title: 'Abyssal Surge incoming', body: 'A cold current hits in 20 minutes. Check your heat.', tag: 'surge' });
  const pod = salvage(s);
  if (exp(s).stage > 0 && !pod.full && pod.fullAt > s.now) out.push({ at: pod.fullAt, title: 'Salvage Pod full', body: 'Your Idle Salvage Pod is full. Collect it before it stops filling.', tag: 'pod' });
  if (s.login.lastClaimDay === dayIndex(s.now)) out.push({ at: (dayIndex(s.now) + 1) * 86_400_000, title: 'New day in the trench', body: 'Login reward, Directives and daily counters have reset.', tag: 'day' });
  if (s.chests.supplyReadyAt > s.now) out.push({ at: s.chests.supplyReadyAt, title: 'Free supply drop', body: 'A free chest is waiting.', tag: 'supply' });
  out.push(...eventReminders(s));
  if (s.pvp.incoming) out.push({ at: s.now, title: 'Incoming raid!', body: `${s.pvp.incoming.attacker} is marching on your dome.`, tag: 'raid' });
  return out.filter((r) => r.at >= s.now).sort((a, b) => a.at - b.at);
}

export const notificationsEnabled = () => enabled && typeof Notification !== 'undefined' && Notification.permission === 'granted';

export async function enableNotifications(on: boolean): Promise<boolean> {
  if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') on = false;
  }
  enabled = on;
  try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* ignore */ }
  return on;
}

async function show(r: Reminder) {
  const opts = { body: r.body, tag: r.tag, icon: '/icons/icon-192x192.png?v=2', badge: '/icons/icon-192x192.png?v=2' };
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (reg) reg.showNotification(r.title, opts); else new Notification(r.title, opts);
}

/** Reschedule when the page is hidden; clear when visible (the in-game UI covers it then). */
export function schedule(s: GameState, wallOffsetMs: number) {
  timers.forEach(clearTimeout); timers = [];
  // The Android / iOS app: the phone itself fires them (Local Notifications), even with the app closed.
  if (document.visibilityState !== 'visible') void scheduleLocal(upcoming(s).filter((r) => r.tag !== 'raid').map((r) => ({ ...r, at: Date.now() + (r.at - s.now - wallOffsetMs) })));
  if (!notificationsEnabled() || document.visibilityState === 'visible') return;
  const prefs = pushPrefs();
  for (const r of upcoming(s).filter((x) => prefs[categoryOf(x.tag)]).slice(0, 8)) {
    const delay = r.at - s.now - wallOffsetMs;
    if (delay < 24 * 3_600_000) timers.push(window.setTimeout(() => void show(r), Math.max(0, delay)));
  }
}
