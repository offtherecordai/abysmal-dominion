import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/**
 * Online builds (VITE_SERVER_URL set) pick up the Nakama server key from server/.env when VITE_SERVER_KEY
 * is not given, so `npm run build:online` works on the server machine with no extra setup.
 * In dev, /v2 is proxied to a local Nakama (npm run server:up) so the game can use ?server=/.
 */
function serverKeyFromEnvFile(): string | undefined {
  try { return /^NAKAMA_SERVER_KEY=(\S+)$/m.exec(readFileSync('server/.env', 'utf8'))?.[1]; } catch { return undefined; }
}

export default defineConfig(() => {
  if (!process.env.VITE_SERVER_KEY) {
    const key = serverKeyFromEnvFile();
    if (key) process.env.VITE_SERVER_KEY = key;
  }
  const nakama = process.env.NAKAMA_DEV_URL ?? 'http://127.0.0.1:7350';
  return {
    server: { proxy: { '/v2': { target: nakama, changeOrigin: true } } },
    preview: { proxy: { '/v2': { target: nakama, changeOrigin: true } } },
  };
});
