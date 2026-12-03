// Bundle the server module for Nakama's JavaScript runtime (goja).
// Nakama finds InitModule and RPC handlers by name in the global scope, so we emit a flat ESM bundle
// (esbuild hoists everything to top level) and strip the trailing `export { ... }` statement.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'build/index.js');
const r = await build({
  entryPoints: [resolve(here, 'src/main.ts')],
  bundle: true, format: 'esm', platform: 'neutral', target: 'es2017',
  write: false, legalComments: 'none', treeShaking: true, charset: 'utf8',
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
});
let code = r.outputFiles[0].text.replace(/\nexport\s*\{[^}]*\};?\s*$/, '\n');
if (/^\s*export\s/m.test(code) || /\bimport\s*\(/.test(code)) throw new Error('bundle still contains module syntax');
if (!/function InitModule\(/.test(code)) throw new Error('InitModule missing from bundle');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, code);
console.log(`server/build/index.js  ${(code.length / 1024).toFixed(1)} KB`);
