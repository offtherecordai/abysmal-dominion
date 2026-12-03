#!/usr/bin/env node
/**
 * Chroma-key CLI — turns sprites drawn on a pure #FF00FF magenta background into clean transparent PNGs.
 *
 *   node tools/chroma-key.mjs <input file|dir> <output dir> [options]
 *
 * Options:
 *   --key #FF00FF       key colour (default pure magenta)
 *   --tolerance 10      0-255; estimated alpha at or below this -> fully transparent
 *   --opaque 235        0-255; estimated alpha at or above this -> pixel kept exactly as drawn
 *   --crisp             hard 0/255 alpha (for pixel art; no semi-transparent edges)
 *   --trim              crop to the visible bounds
 *   --pad 2             padding kept around the trimmed sprite
 *   --report file.json  write per-sprite stats
 *   --allow-tint        don't fail on magenta-tinted pixels (e.g. intentionally purple art)
 *
 * Exits non-zero if any output still has visible key-coloured or key-tinted pixels (handy in CI).
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { DEFAULTS, alphaBounds, chromaKey, crop, parseHex, residualKeyPixels, tintedPixels } from './chroma-core.mjs';

function parseArgs(argv) {
  const pos = [], o = { tolerance: DEFAULTS.tolerance, opaque: DEFAULTS.opaque, crisp: false, trim: false, allowTint: false, pad: 0, key: DEFAULTS.key, report: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const k = a.slice(2);
    if (k === 'crisp' || k === 'trim') o[k] = true;
    else if (k === 'allow-tint') o.allowTint = true;
    else if (k === 'key') o.key = parseHex(argv[++i]);
    else if (k === 'report') o.report = argv[++i];
    else if (k in o) o[k] = Number(argv[++i]);
    else throw new Error(`Unknown option --${k}`);
  }
  if (pos.length < 2) {
    console.error('usage: chroma-key <input file|dir> <output dir> [--tolerance n] [--opaque n] [--crisp] [--trim] [--pad n] [--key #RRGGBB]');
    process.exit(2);
  }
  return { input: pos[0], output: pos[1], o };
}

function listPngs(input) {
  const st = fs.statSync(input);
  if (st.isFile()) return [input];
  return fs.readdirSync(input).filter((f) => f.toLowerCase().endsWith('.png')).sort().map((f) => path.join(input, f));
}

function processFile(file, outDir, o) {
  const png = PNG.sync.read(fs.readFileSync(file));
  const data = new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length);
  const stats = chromaKey(data, { key: o.key, tolerance: o.tolerance, opaque: o.opaque, crisp: o.crisp });
  let out = { data, w: png.width, h: png.height };
  if (o.trim) {
    const b = alphaBounds(data, png.width, png.height);
    if (b) out = crop(data, png.width, png.height, b, o.pad);
  }
  const residual = residualKeyPixels(out.data, o.key);
  const tinted = tintedPixels(out.data, o.key);
  const dst = new PNG({ width: out.w, height: out.h });
  Buffer.from(out.data.buffer, out.data.byteOffset, out.data.length).copy(dst.data);
  const outPath = path.join(outDir, path.basename(file));
  fs.writeFileSync(outPath, PNG.sync.write(dst));
  return {
    file: path.basename(file), in: `${png.width}x${png.height}`, out: `${out.w}x${out.h}`,
    transparentPct: +((stats.cleared / stats.pixels) * 100).toFixed(1), edgePixels: stats.edge, residualKeyPixels: residual, tintedPixels: tinted,
  };
}

const { input, output, o } = parseArgs(process.argv.slice(2));
fs.mkdirSync(output, { recursive: true });
const files = listPngs(input);
if (!files.length) { console.error(`No PNGs in ${input}`); process.exit(1); }
const results = files.map((f) => processFile(f, output, o));
console.table(results);
if (o.report) fs.writeFileSync(o.report, JSON.stringify(results, null, 2));
const dirty = results.filter((r) => r.residualKeyPixels > 0 || (!o.allowTint && r.tintedPixels > 0));
if (dirty.length) {
  console.error(`✗ ${dirty.length} sprite(s) still contain key-coloured or key-tinted pixels: ${dirty.map((r) => r.file).join(', ')}`);
  process.exit(1);
}
console.log(`✓ ${results.length} sprite(s) keyed → ${output} (0 residual, 0 tinted pixels)`);
