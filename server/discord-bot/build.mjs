// Bundle the Discord bot and its libraries into one file the server runs with plain Node (no npm install there).
import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [resolve(here, 'src/main.ts')], outfile: resolve(here, 'build/bot.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'none', logLevel: 'warning',
  // discord.js loads these optional speed-ups only when installed; the bot works without them.
  external: ['zlib-sync', 'bufferutil', 'utf-8-validate', 'erlpack', '@discordjs/opus', 'ffmpeg-static', 'sodium-native', 'libsodium-wrappers'],
  // Some bundled libraries still call require(): give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log('server/discord-bot/build/bot.mjs written');
