/**
 * Phone notifications: the five categories players switch on or off in Settings → Notifications, the FCM token the
 * game server pushes to (Incoming Hostile Fleet, Covenant Rally Launched), and the on-device schedule for the rest
 * (src/platform/notify.ts). On Android and iOS this uses the Capacitor Push Notifications and Local Notifications
 * plugins when the app was built with them (docs/native-apps.md); on the web every call quietly does nothing more
 * than the browser notifications the game already had.
 */
export type PushCategory = 'hostile' | 'timers' | 'oxygen' | 'events' | 'rally';
export const PUSH_CATEGORIES: { id: PushCategory; name: string; help: string }[] = [
  { id: 'hostile', name: 'Incoming Hostile Fleet', help: 'High priority: a fleet is sailing at your dome' },
  { id: 'timers', name: 'Building & Naval Academy Complete', help: 'Upgrades, research, training and repairs finishing' },
  { id: 'oxygen', name: 'Oxygen (O₂) Full', help: 'Your Oxygen tanks are full again' },
  { id: 'events', name: 'Kraken Hunt & Sunken Citadel Soon', help: 'Hunts, the Citadel battle and events about to start' },
  { id: 'rally', name: 'Covenant Rally Launched', help: 'A Covenant member is mustering a rally' },
];
const KEY = 'ad.push.prefs';
export function pushPrefs(): Record<PushCategory, boolean> {
  const out = { hostile: true, timers: true, oxygen: true, events: true, rally: true };
  try { Object.assign(out, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* defaults */ }
  return out;
}
export function setPushPref(id: PushCategory, on: boolean) {
  const p = { ...pushPrefs(), [id]: on };
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
  void registerPush(lastRpc); // tell the server at once
}
/** Which category a reminder from notify.ts belongs to. */
export function categoryOf(tag: string): PushCategory {
  if (tag === 'raid') return 'hostile';
  if (tag === 'stamina') return 'oxygen';
  if (tag.startsWith('sd-') || tag.startsWith('ev-') || tag.startsWith('kr-') || tag.startsWith('cit-')) return 'events';
  return 'timers';
}

interface CapPlugins {
  PushNotifications?: {
    requestPermissions(): Promise<{ receive: string }>; register(): Promise<void>;
    addListener(ev: 'registration' | 'registrationError', cb: (x: { value?: string; error?: string }) => void): Promise<unknown> | unknown;
    createChannel?(c: { id: string; name: string; importance: number; description?: string; vibration?: boolean }): Promise<void>;
  };
  LocalNotifications?: {
    requestPermissions(): Promise<{ display: string }>;
    schedule(o: { notifications: { id: number; title: string; body: string; schedule?: { at: Date; allowWhileIdle?: boolean }; channelId?: string }[] }): Promise<unknown>;
    cancel(o: { notifications: { id: number }[] }): Promise<void>;
    createChannel?(c: { id: string; name: string; importance: number }): Promise<void>;
  };
}
type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: CapPlugins };
const cap = () => (globalThis as { Capacitor?: Cap }).Capacitor;
export const nativePlugins = (): CapPlugins | null => (cap()?.isNativePlatform?.() ? cap()?.Plugins ?? null : null);

let lastRpc: ((id: string, payload: unknown) => Promise<unknown>) | null = null;
let token = '';
/** Ask for permission (once), get the FCM token, and send it with the category switches to the game server. */
export async function registerPush(rpc: ((id: string, payload: unknown) => Promise<unknown>) | null): Promise<boolean> {
  lastRpc = rpc;
  const P = nativePlugins()?.PushNotifications;
  if (!P || !rpc) return false;
  try {
    if (!token) {
      const perm = await P.requestPermissions();
      if (perm.receive !== 'granted') return false;
      await P.createChannel?.({ id: 'hostile', name: 'Incoming Hostile Fleet', importance: 5, vibration: true });
      await P.createChannel?.({ id: 'general', name: 'Abysmal Dominion', importance: 3 });
      token = await new Promise<string>((res) => { void P.addListener('registration', (x) => res(x.value ?? '')); void P.addListener('registrationError', () => res('')); void P.register(); setTimeout(() => res(''), 15_000); });
    }
    if (!token) return false;
    await rpc('ad_push_register', { token, platform: cap()?.getPlatform?.() === 'ios' ? 'ios' : 'android', prefs: pushPrefs() });
    return true;
  } catch { return false; }
}

/** Phone-side schedule (Local Notifications): replaces the previous batch. Returns false where the plugin is missing. */
let scheduled: number[] = [];
export async function scheduleLocal(list: { at: number; title: string; body: string; tag: string }[]): Promise<boolean> {
  const L = nativePlugins()?.LocalNotifications;
  if (!L) return false;
  try {
    if (scheduled.length) await L.cancel({ notifications: scheduled.map((id) => ({ id })) });
    const prefs = pushPrefs();
    const items = list.filter((r) => prefs[categoryOf(r.tag)] && r.at > Date.now() + 5000).slice(0, 12).map((r, i) => ({ id: 7000 + i, title: r.title, body: r.body, schedule: { at: new Date(r.at), allowWhileIdle: true }, channelId: categoryOf(r.tag) === 'hostile' ? 'hostile' : 'general' }));
    scheduled = items.map((x) => x.id);
    if (items.length) await L.schedule({ notifications: items });
    return true;
  } catch { return false; }
}
