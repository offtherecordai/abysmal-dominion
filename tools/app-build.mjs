#!/usr/bin/env node
/**
 * Build the game for the iOS and Android apps and copy it into both native projects.
 *   npm run app:build
 *
 * The apps talk to the live game server. They need its server key, which is not a secret (every player's browser
 * already has it: see src/net/server.ts) but is not kept in this public repository either. It is taken from
 * VITE_SERVER_KEY when set, otherwise read from the live site's own game files.
 */
import { execFileSync } from 'node:child_process';

const SERVER = (process.env.APP_SERVER_URL || 'https://play.abysmaldominion.com').replace(/\/+$/, '');

async function liveKey() {
  const html = await (await fetch(`${SERVER}/`)).text();
  const js = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
  if (!js) throw new Error(`No game script found on ${SERVER}`);
  const key = (await (await fetch(SERVER + js)).text()).match(/VITE_SERVER_KEY:"([^"]+)"/)?.[1];
  if (!key) throw new Error(`No server key found in ${SERVER}${js}`);
  return key;
}

const major = Number(process.versions.node.split('.')[0]);
if (major < 24) { console.error(`Capacitor needs Node.js 24 or newer (this is ${process.versions.node}).`); process.exit(1); }

const key = process.env.VITE_SERVER_KEY || await liveKey();
const env = { ...process.env, VITE_SERVER_URL: SERVER, VITE_SERVER_KEY: key };
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
run('npx', ['tsc', '--noEmit']);
run('npx', ['vite', 'build', '--outDir', 'dist-app', '--emptyOutDir']);
run('npx', ['cap', 'sync']);
console.log(`\nApp build ready (server ${SERVER}). Open it with: npm run app:ios  or  npm run app:android`);
