/**
 * Local "come back" notifications for the timers that drive return sessions.
 * Web limitation: these fire only while the tab or installed PWA is alive (background tabs included).
 * Server push (Web Push / APNs / FCM) needs the backend from issue #2; `upcoming()` is the payload it would send.
 */
import { BUILDINGS } from '../data/buildings';
import { CHARGE_REGEN_SEC, chargeCap, nextSurgeStart } from '../core/economy';
import type { GameState } from '../core/state';

const PREF_KEY = 'abysmal-dominion.notify';
let enabled = false;
try { enabled = localStorage.getItem(PREF_KEY) === '1'; } catch { /* ignore */ }
let timers: number[] = [];

export interface Reminder { at: number; title: string; body: string; tag: string }

/** The reminders a player cares about, soonest first. */
export function upcoming(s: GameState): Reminder[] {
  const out: Reminder[] = [];
  for (const q of s.queues.build) out.push({ at: q.endAt, title: 'Construction complete', body: `${BUILDINGS[q.building!].name} reached Lv ${q.amount}.`, tag: `b-${q.id}` });
  if (s.queues.research) out.push({ at: s.queues.research.endAt, title: 'Trench Engineering complete', body: 'The Research Archive finished a project.', tag: 'research' });
  if (s.queues.train) out.push({ at: s.queues.train.endAt, title: 'Subs commissioned', body: `${s.queues.train.amount} submarines left the Drydock.`, tag: 'train' });
  if (s.queues.repair) out.push({ at: s.queues.repair.endAt, title: 'Repairs complete', body: `${s.queues.repair.amount} subs are back in service.`, tag: 'repair' });
  const missing = chargeCap(s) - s.charge;
  if (missing > 0) out.push({ at: s.now + missing * CHARGE_REGEN_SEC * 1000, title: 'Searchlight charged', body: 'Your Searchlight is full. Leviathans await.', tag: 'stamina' });
  out.push({ at: nextSurgeStart(s) - 20 * 60_000, title: 'Abyssal Surge incoming', body: 'A cold current hits in 20 minutes. Check your heat.', tag: 'surge' });
  if (s.chests.supplyReadyAt > s.now) out.push({ at: s.chests.supplyReadyAt, title: 'Free supply drop', body: 'A free chest is waiting.', tag: 'supply' });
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
  if (!notificationsEnabled() || document.visibilityState === 'visible') return;
  for (const r of upcoming(s).slice(0, 8)) {
    const delay = r.at - s.now - wallOffsetMs;
    if (delay < 24 * 3_600_000) timers.push(window.setTimeout(() => void show(r), Math.max(0, delay)));
  }
}
