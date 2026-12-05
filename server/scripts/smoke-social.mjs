// Multiplayer end-to-end check (needs ALLOW_DEV_RESET=true, i.e. `./setup-env.sh --testing`):
//   node server/scripts/smoke-social.mjs [http://127.0.0.1:7350] [serverKey]
// Two fresh players: alliances, chat, moderation, and a real raid from one dome to the other.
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
  if (!b.token) throw new Error(`sign-in failed: ${JSON.stringify(b)}`);
  return b.token;
}
async function rpc(token, id, payload = {}) {
  const r = await fetch(`${base}/v2/rpc/${id}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(JSON.stringify(payload)) });
  const b = await r.json();
  return { status: r.status, body: b.payload ? JSON.parse(b.payload) : b };
}
const userIdOf = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).uid;

const run = Date.now().toString(36);
const A = await signIn(`social-a-${run}`), B = await signIn(`social-b-${run}`);
const aId = userIdOf(A), bId = userIdOf(B);
await rpc(A, 'ad_act', { cmds: [{ t: 'rename', a: ['Admiral Vex'] }] });
await rpc(B, 'ad_act', { cmds: [{ t: 'rename', a: ['Captain Moor'] }] });
const badName = await rpc(A, 'ad_act', { cmds: [{ t: 'rename', a: ['sh1t lord'] }] });
check('offensive commander name refused', badName.body.results?.[0]?.ok === false, badName.body.results?.[0]?.reason);

// --- Alliances
const poor = await rpc(A, 'ad_alliance_create', { name: `Deep ${run}`, tag: 'DP' });
check('founding costs gems', poor.body.result?.ok === false, poor.body.result?.reason);
await rpc(A, 'ad_dev', { gems: 1000 });
const created = await rpc(A, 'ad_alliance_create', { name: `Deep ${run}`, tag: 'dp', description: 'Testing crew' });
check('alliance created', created.body.result?.ok === true && created.body.mine?.tag === 'DP', created.body.result?.reason);
check('founder is leader and save shows the badge', created.body.mine?.roster?.[0]?.role === 'leader' && created.body.state?.alliance?.tag === 'DP');
const dup = await rpc(B, 'ad_alliance_create', { name: `Deep ${run}`, tag: 'XX' });
check('duplicate alliance name refused', dup.body.result?.ok === false);
const list = await rpc(B, 'ad_alliances');
const found = list.body.open?.find((g) => g.id === created.body.mine?.id);
check('open alliances are listed', !!found, `${list.body.open?.length} open`);
const joined = await rpc(B, 'ad_alliance_join', { id: created.body.mine.id });
check('second player joins', joined.body.result?.ok === true && joined.body.mine?.roster?.length === 2, joined.body.result?.reason);

// --- Chat
const sent = await rpc(A, 'ad_chat_send', { channel: 'alliance', text: 'Hold the vents, crew!' });
check('alliance chat send', sent.status === 200 && sent.body.messages?.some((m) => m.text === 'Hold the vents, crew!'));
const seen = await rpc(B, 'ad_chat_list', { channel: 'alliance' });
const msg = seen.body.messages?.find((m) => m.text === 'Hold the vents, crew!');
check('ally sees the message with name and tag', !!msg && msg.name.startsWith('Admiral Vex') && msg.tag === 'DP', msg && `${msg.name} [${msg.tag}]`);
const rude = await rpc(B, 'ad_chat_send', { channel: 'world', text: 'you are a f u c k i n g idiot, shit' });
const rudeMsg = rude.body.messages?.find((m) => m.senderId === bId);
check('world chat masks profanity', !!rudeMsg && !/shit/i.test(rudeMsg.text), rudeMsg?.text);
let limited = false;
for (let i = 0; i < 4; i++) { const r = await rpc(B, 'ad_chat_send', { channel: 'world', text: `spam ${i}` }); if (r.status >= 400) limited = true; }
check('chat rate limit kicks in', limited);
const rep = await rpc(A, 'ad_chat_report', { messageId: rudeMsg?.id ?? 'x', senderId: bId, text: rudeMsg?.text, channel: 'world' });
check('report accepted', rep.status === 200);
await rpc(A, 'ad_act', { cmds: [{ t: 'block', a: [bId] }] });
const afterBlock = await rpc(A, 'ad_chat_list', { channel: 'world' });
check('blocked player hidden from chat', !afterBlock.body.messages?.some((m) => m.senderId === bId));

// --- Raids: alliance-mates can't raid each other; after B leaves, A raids B.
await rpc(A, 'ad_dev', { endPeace: true, troops: 200 });
await rpc(B, 'ad_dev', { endPeace: true, resources: 40000 });
const squad = { ironclad: 60, rifleman: 50, sapper: 40, rally: 0 };
const friendly = await rpc(A, 'ad_raid', { target: bId, squad, hero: '' });
check('cannot raid an alliance member', friendly.body.result?.ok === false, friendly.body.result?.reason);
const left = await rpc(B, 'ad_alliance_leave');
check('member leaves alliance', left.body.result?.ok === true && !left.body.mine);
const targets = await rpc(A, 'ad_targets');
const tB = targets.body.targets?.find((t) => t.id === bId);
check('real player appears as a raid target', !!tB && tB.inRange && !tB.protected, tB && `${tB.name}, Lv ${tB.obelisk}, ${tB.travelSec}s away`);
const scout = await rpc(A, 'ad_scout', { target: bId });
check('scout report on a real player', scout.body.result?.ok === true && scout.body.intel?.troops?.ironclad >= 0, scout.body.result?.reason);
const bBefore = (await rpc(B, 'ad_load')).body.state;
const raid = await rpc(A, 'ad_raid', { target: bId, squad, hero: '' });
check('raid launched', raid.body.result?.ok === true, raid.body.result?.reason);
const bWarned = (await rpc(B, 'ad_load')).body.state;
check('defender is warned of the incoming raid', bWarned.pvp.realIncoming?.length === 1, bWarned.pvp.realIncoming?.[0]?.attackerName);
const again = await rpc(A, 'ad_raid', { target: bId, squad: { ironclad: 1, rifleman: 0, sapper: 0, rally: 0 }, hero: '' });
check('no double raid on the same target', again.body.result?.ok === false, again.body.result?.reason);
await rpc(A, 'ad_dev', { arriveNow: true });
const bAfter = (await rpc(B, 'ad_load')).body.state; // the defender loading settles the battle
const hist = bAfter.pvp.history?.[0];
check('battle settled when the defender logged in', !!hist && hist.real && hist.dir === 'in' && !bAfter.pvp.realIncoming?.length, hist && `${hist.won ? 'defended' : 'raided'} by ${hist.name}`);
const aAfter = (await rpc(A, 'ad_load')).body.state;
const out = aAfter.pvp.history?.[0];
check('attacker gets the matching report', !!out && out.real && out.dir === 'out' && out.won === !hist.won);
const taken = ['obsidian', 'ventgas', 'rations', 'orichalcum'].reduce((a, r) => a + (out.loot?.[r] ?? 0), 0);
const lostRes = ['obsidian', 'ventgas', 'rations', 'orichalcum'].reduce((a, r) => a + Math.max(0, bBefore.resources[r] - bAfter.resources[r]), 0);
check('loot moved between the two saves', out.won ? taken > 0 && bAfter.pvp.veilUntil > Date.now() : taken === 0, `${taken} taken${out.won ? `, defender dropped ≥${lostRes}` : ''}`);
const shielded = await rpc(A, 'ad_raid', { target: bId, squad: { ironclad: 5, rifleman: 0, sapper: 0, rally: 0 }, hero: '' });
if (out.won) check('defeated dome gets an emergency shield', shielded.body.result?.ok === false, shielded.body.result?.reason);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll multiplayer checks passed');
process.exit(failures ? 1 : 0);
