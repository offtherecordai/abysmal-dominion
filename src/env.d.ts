/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Nakama server base URL ("/" = same origin behind the reverse proxy). Unset = offline single-player build. */
  readonly VITE_SERVER_URL?: string;
  /** Nakama server key (public identifier, not a secret). */
  readonly VITE_SERVER_KEY?: string;
  readonly VITE_DEV_TOOLS?: string;
}
