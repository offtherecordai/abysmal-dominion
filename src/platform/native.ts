/** True inside the iOS and Android apps (Capacitor puts its bridge on `window` before the game loads). */
export function isNativeApp(): boolean {
  return !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
}

interface AppPlugin { addListener(ev: 'backButton', cb: (e: { canGoBack: boolean }) => void): unknown; exitApp(): Promise<void> }
/**
 * The Android hardware Back button (Capacitor App plugin). `step` closes whatever is on top and says whether it did;
 * at the root Dome screen a second press within two seconds leaves the app, the first only warns.
 */
export function handleBackButton(step: () => boolean, warn: (text: string) => void): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: { App?: AppPlugin } } }).Capacitor;
  const app = cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android' ? cap.Plugins?.App : undefined;
  if (!app) return false;
  let armedAt = 0;
  app.addListener('backButton', () => {
    if (step()) { armedAt = 0; return; }
    if (Date.now() - armedAt < 2000) { void app.exitApp(); return; }
    armedAt = Date.now();
    warn('Press Back again to leave the Trench');
  });
  return true;
}
