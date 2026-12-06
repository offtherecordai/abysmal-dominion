/** True inside the iOS and Android apps (Capacitor puts its bridge on `window` before the game loads). */
export function isNativeApp(): boolean {
  return !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
}
