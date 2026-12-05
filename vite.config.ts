import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Online builds (VITE_SERVER_URL set) pick up the Nakama server key from server/.env when VITE_SERVER_KEY
 * is not given, so `npm run build:online` works on the server machine with no extra setup.
 * In dev, /v2 is proxied to a local Nakama (npm run server:up) so the game can use ?server=/.
 */
function serverKeyFromEnvFile(): string | undefined {
  try { return /^NAKAMA_SERVER_KEY=(\S+)$/m.exec(readFileSync('server/.env', 'utf8'))?.[1]; } catch { return undefined; }
}

/**
 * precache.json: the pictures the service worker stores at install, so the first screens work offline after one
 * visit. Everything in public/sprites except the large full-length hero paintings (heroes/), which are cached the
 * first time a hero's page is opened.
 */
function precacheList(): Plugin {
  const walk = (dir: string, base: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f), url = `${base}/${f}`;
    return statSync(p).isDirectory() ? (url === '/sprites/heroes' ? [] : walk(p, url)) : [url];
  });
  return {
    name: 'precache-list', apply: 'build',
    generateBundle(_opts, bundle) {
      let files: string[] = [];
      try { files = walk('public/sprites', '/sprites').filter((u) => /\.(png|jpe?g|webp|svg)$/.test(u)).sort(); } catch { /* no sprites folder */ }
      // The Trench Map's low-detail seabed and rim (the sharp tiles are fetched as the player pans).
      try { files.push(...readdirSync('public/terrain').filter((f) => /^(lo\d+_\d+|rim)\.webp$/.test(f)).sort().map((f) => `/terrain/${f}`)); } catch { /* no terrain */ }
      // The ambient theme, so music plays offline after the first visit.
      try { files.push(...readdirSync('public/audio').filter((f) => /\.mp3$/.test(f)).map((f) => `/audio/${f}`)); } catch { /* no audio */ }
      // Code chunks loaded on demand (the battle scene): cached at install so they work offline from the first visit.
      for (const [name, chunk] of Object.entries(bundle)) if (chunk.type === 'chunk' && !chunk.isEntry) files.push(`/${name}`);
      this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) });
    },
  };
}

export default defineConfig(() => {
  if (!process.env.VITE_SERVER_KEY) {
    const key = serverKeyFromEnvFile();
    if (key) process.env.VITE_SERVER_KEY = key;
  }
  const nakama = process.env.NAKAMA_DEV_URL ?? 'http://127.0.0.1:7350';
  // Owner tools: only the hash of VITE_DEV_KEY goes into the bundle (utils/devEnforcer.ts compares against it).
  const devKey = (process.env.VITE_DEV_KEY ?? '').trim();
  return {
    plugins: [precacheList()],
    define: { __DEV_KEY_HASH__: JSON.stringify(devKey ? createHash('sha256').update(devKey).digest('hex') : '') },
    server: { proxy: { '/v2': { target: nakama, changeOrigin: true } } },
    preview: { proxy: { '/v2': { target: nakama, changeOrigin: true } } },
  };
});
