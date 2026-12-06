// End-to-end check against a running server:  node server/scripts/smoke.mjs [http://127.0.0.1:7350] [serverKey]
// Signs in two test devices, plays a few commands, checks leaderboards and that bad input is refused.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const envKey = (() => { try { return /NAKAMA_SERVER_KEY=(\S+)/.exec(readFileSync(resolve(here, '../.env'), 'utf8'))?.[1]; } catch { return undefined; } })();
const base = (process.argv[2] ?? 'http://127.0.0.1:7350').replace(/\/$/, '');
const key = process.argv[3] ?? envKey ?? 'defaultkey';
let failures = 0;
const check = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`); if (!cond) failures++; };

async function signIn(id) {
  const r = await fetch(`${base}/v2/account/authenticate/device?create=true`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  const b = await r.json();
  if (!b.token) throw new Error(`sign-in failed: ${r.status} ${JSON.stringify(b)}`);
  return b.token;
}
async function rpc(token, id, payload = {}) {
  const r = await fetch(`${base}/v2/rpc/${id}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(JSON.stringify(payload)) });
  const b = await r.json();
  return { status: r.status, body: b.payload ? JSON.parse(b.payload) : b };
}

const run = Date.now().toString(36);
const t1 = await signIn(`smoke-a-${run}`), t2 = await signIn(`smoke-b-${run}`);
check('device sign-in', !!t1 && !!t2);

const load = await rpc(t1, 'ad_load');
check('ad_load creates a game', load.status === 200 && load.body.state?.plots?.p_magmacore?.level === 1, `magmacore Lv ${load.body.state?.plots?.p_magmacore?.level}`);
const drift = Math.abs(load.body.serverNow - Date.now());
check('server clock drives the game', drift < 60_000, `${drift} ms drift`);
console.log(`      state size ${(JSON.stringify(load.body.state).length / 1024).toFixed(1)} KB`);

const t0 = performance.now();
const act = await rpc(t1, 'ad_act', { cmds: [{ t: 'build', a: ['p_magmacore'] }, { t: 'claimlogin' }, { t: 'build', a: ['p_magmacore'] }] });
check('ad_act runs commands in order', act.status === 200 && act.body.results?.[0]?.ok === true && act.body.results?.[2]?.ok === false, JSON.stringify(act.body.results?.map((r) => r.ok)));
console.log(`      round trip ${(performance.now() - t0).toFixed(0)} ms`);
check('build queued on the server', act.body.state?.queues?.build?.length === 1);

const reload = await rpc(t1, 'ad_load');
check('progress is saved', reload.body.state?.queues?.build?.length === 1);

const cheat = await rpc(t1, 'ad_act', { cmds: [{ t: 'march', a: ['monster', 'b1', { ironclad: -5000, rifleman: 5100, sapper: 0 }, ''] }, { t: 'grantCrystals', a: [1e9] }] });
check('negative-troop cheat refused', cheat.body.results?.[0]?.reason === 'Invalid request');
check('unknown command refused', cheat.body.results?.[1]?.reason === 'Unknown command');
const sameTroops = (a, b) => ['ironclad', 'rifleman', 'sapper'].every((c) => a?.[c] === b?.[c]);
check('troops unchanged after cheat attempt', sameTroops(cheat.body.state?.troops, reload.body.state?.troops), JSON.stringify([reload.body.state?.troops, cheat.body.state?.troops]));

const bad = await rpc(t1, 'ad_act', 'not an object');
check('malformed request rejected', bad.status >= 400, `HTTP ${bad.status}`);

const noAuth = await fetch(`${base}/v2/rpc/ad_load`, { method: 'POST', body: '"{}"' });
check('RPC without sign-in rejected', noAuth.status === 401, `HTTP ${noAuth.status}`);

const buy = await rpc(t1, 'ad_purchase', { ref: 'builder_drone', provider: 'mock', receipt: `mock-builder_drone-${run}` });
if (buy.body.purchase?.ok) check('mock purchase delivered (ALLOW_MOCK_PAYMENTS=true)', buy.body.state?.builderDroneUntil > Date.now());
else check('mock purchase refused (ALLOW_MOCK_PAYMENTS=false)', buy.body.purchase?.ok === false, buy.body.purchase?.reason);
const replay = await rpc(t1, 'ad_purchase', { ref: 'crystal_pack_s', provider: 'mock', receipt: `mock-builder_drone-${run}` });
check('receipt replay refused', replay.body.purchase?.ok === false);

await rpc(t2, 'ad_load');
const lb = await rpc(t2, 'ad_leaderboard', { board: 'power' });
check('power leaderboard lists real players with ranks', lb.status === 200 && (lb.body.rows?.length ?? 0) >= 2 && lb.body.you?.rank >= 1, `${lb.body.rows?.length} rows, you #${lb.body.you?.rank}`);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
