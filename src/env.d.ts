/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Nakama server base URL ("/" = same origin behind the reverse proxy). Unset = offline single-player build. */
  readonly VITE_SERVER_URL?: string;
  /** Nakama server key (public identifier, not a secret). */
  readonly VITE_SERVER_KEY?: string;
  readonly VITE_DEV_TOOLS?: string;
}
/** SHA-256 (hex) of the build's VITE_DEV_KEY, or ''. The key itself is never referenced by the app, so it never reaches the bundle. */
declare const __DEV_KEY_HASH__: string;
