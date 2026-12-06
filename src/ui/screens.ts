/** Screens reached from the dock or the Dominion, loaded on first use (ui/lazy.ts): Quests, Events, Sub-Level Push, Heroes, Covenant and Raids. */
import { stormCard } from './stormui';
import { linkCoords } from './coords';
import { DAILY_MILESTONES, DAILY_QUESTS, LOGIN_REWARDS } from '../data/content';
import { KEY_ODDS, PITY } from '../data/heroes';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { TROOPS, TROOP_CLASSES, squadSize } from '../data/troops';
import * as A from '../core/actions';
import { armyPower } from '../core/combat';
import * as E from '../core/economy';
import { fmtNum, fmtTime } from '../core/format';
import * as P from '../core/progress';
import { leaderboard, type Board } from '../core/social';
import { dayIndex, type GameState } from '../core/state';
import { battleCard } from './citadel';
import { crownIcon } from './icons';
import { heroesScreen } from './heroui';
import { marchComposer } from './command';
import { covenantScreen } from './expcov';
import { sublevelScreen } from './sublevel';
import * as Ar from '../core/ops/crucible';
import * as V from '../core/pvp';
import * as G from '../core/veil';
import { veilRivalRow, veilStatus, veilTimer } from './veil';
import { veilIcon } from './veilfx';
import { pendingMail } from '../platform/liveops';
import { costHtml, esc, withItemIcons } from './html';
import * as Wd from '../core/warden';
import { predatorIcon } from './profile';
import { chips, dot, grantLabel, pane, tutClass } from './common';
import type { UiState } from './types';

// ---------------- Quests ----------------
export function questsView(s: GameState, ui: UiState): string {
  const ch = P.currentChapter(s);
  const chapter = ch ? `<div class="card"><h3>Chapter ${ch.n}: ${esc(ch.title)}</h3>${ch.lore ? `<p class="lore">${esc(ch.lore)}</p>` : ''}
    ${ch.quests.map((q) => { const [a, b] = P.questProgress(s, q); const claimed = s.quests.claimed.includes(q.id); const done = a >= b;
      return `<div class="quest ${claimed ? 'claimed' : done ? 'ready' : ''}"><div class="grow"><b>${esc(q.text)}</b><div class="bar"><div style="width:${(a / b) * 100}%"></div></div>${chips(q.reward)}</div>
        <span class="meta">${fmtNum(a)}/${fmtNum(b)}</span><button class="btn sm${tutClass(ui, s, `quest-${q.id}`)}" data-act="claimquest" data-v="${q.id}" ${done && !claimed ? '' : 'disabled'}>${claimed ? '✓' : 'Claim'}</button>${done && !claimed ? dot(1) : ''}</div>`; }).join('')}
    <div class="quest chest ${P.chapterChestReady(s) ? 'ready' : ''}"><div class="grow"><b>📦 Chapter Chest</b>${chips(ch.chest)}</div><button class="btn sm glow" data-act="chapterchest" ${P.chapterChestReady(s) ? '' : 'disabled'}>Open</button></div></div>`
    : `<div class="card"><h3>All chapters complete</h3><p class="meta">More chapters arrive with new seasons.</p></div>`;
  const dp = P.dailyPoints(s);
  const daily = `<div class="card"><h3>Daily Quests · resets in <span data-until="${(dayIndex(s.now) + 1) * 86400000}">${fmtTime(((dayIndex(s.now) + 1) * 86400000 - s.now) / 1000)}</span></h3>
    <div class="milestones">${DAILY_MILESTONES.map((m, i) => { const ok = dp >= m.points, c = s.daily.milestonesClaimed.includes(i);
      return `<button class="milestone ${ok && !c ? 'ready' : ''} ${c ? 'claimed' : ''}" data-act="dailymilestone" data-v="${i}" ${ok && !c ? '' : 'disabled'}><b>${m.points}</b><span>${grantLabel(m.reward[0])}</span></button>`; }).join('')}</div>
    <div class="bar mt"><div style="width:${dp}%"></div></div>
    ${DAILY_QUESTS.map((q) => { const p = P.dailyProgress(s, q.id), c = s.daily.claimed.includes(q.id);
      return `<div class="quest ${c ? 'claimed' : p >= q.count ? 'ready' : ''}"><div class="grow"><b>${esc(q.text)}</b> <span class="meta">+${q.points} activity</span></div><span class="meta">${p}/${q.count}</span>
        <button class="btn sm" data-act="claimdaily" data-v="${q.id}" ${p >= q.count && !c ? '' : 'disabled'}>${c ? '✓' : 'Claim'}</button></div>`; }).join('')}</div>`;
  const nd = P.nextLoginDay(s);
  const login = `<div class="card"><h3>Login Streak · Day ${P.loginClaimable(s) ? nd + 1 : s.login.streak} of 7</h3><p class="meta">Miss a day and the streak resets.</p>
    <div class="login-row">${LOGIN_REWARDS.map((g, i) => { const claimedToday = !P.loginClaimable(s) && i < s.login.streak; const today = P.loginClaimable(s) && i === nd;
      return `<div class="login-day ${today ? 'today' : ''} ${claimedToday || (P.loginClaimable(s) && i < nd) ? 'claimed' : ''} ${i === 6 ? 'big' : ''}"><b>Day ${i + 1}</b><span>${g.map(grantLabel).join(' + ')}</span></div>`; }).join('')}</div>
    <button class="btn glow mt" data-act="claimlogin" ${P.loginClaimable(s) ? '' : 'disabled'}>${P.loginClaimable(s) ? `Claim Day ${nd + 1}` : 'Come back tomorrow'}</button></div>`;
  const chest = `<div class="card"><h3>Free Supply Drop</h3><div class="row-flex"><span class="grow">${chips(P.supplyChestContents(s))}</span>
    ${P.supplyChestReady(s) ? '<button class="btn glow" data-act="supply">Open free chest</button>' : `<span class="meta">Next in <b data-until="${s.chests.supplyReadyAt}">${fmtTime((s.chests.supplyReadyAt - s.now) / 1000)}</b></span>`}</div></div>`;
  const mail = pendingMail(s).map((m) => `<div class="quest ready"><div class="grow"><b>✉ ${esc(m.title)}</b><div class="meta">${linkCoords(m.body)}</div>${chips(m.grants)}</div><button class="btn sm glow" data-act="claimmail" data-v="${esc(m.id)}">Claim</button></div>`).join('');
  return pane(ui, 'Quests & Rewards', 'Chapters, daily tasks and streak rewards.', `${mail ? `<div class="card"><h3>Mailbox</h3>${mail}</div>` : ''}
    <div class="two-col"><div>${chapter}${daily}</div><div>${login}${chest}</div></div>`);
}

// ---------------- Events ----------------
export function eventsView(s: GameState, ui: UiState): string {
  const evs = P.eventWindows(s).map((w) => {
    const pts = Math.floor(s.events.points[w.key] ?? 0);
    const claimed = s.events.claimed[w.key] ?? [];
    return `<div class="tile-card event ${w.active ? 'live' : ''}"><h4>${esc(w.def.name)} ${w.active ? '<span class="tag live">LIVE</span>' : '<span class="tag">SOON</span>'}</h4>
      <div class="meta">${esc(w.def.blurb)}</div><div class="meta">${esc(w.def.scoring)}</div>
      <div class="meta">${w.active ? 'Ends' : 'Starts'} in <b data-until="${w.active ? w.endAt : w.startAt}">${fmtTime(((w.active ? w.endAt : w.startAt) - s.now) / 1000)}</b> · Your points: <b>${fmtNum(pts)}</b></div>
      ${w.def.tiers.map((t, i) => `<div class="quest ${claimed.includes(i) ? 'claimed' : pts >= t.points ? 'ready' : ''}"><div class="grow"><b>${fmtNum(t.points)} pts</b>${chips(t.reward)}</div>
        <button class="btn sm" data-act="eventclaim" data-v="${w.def.id}" data-i="${i}" ${w.active && pts >= t.points && !claimed.includes(i) ? '' : 'disabled'}>${claimed.includes(i) ? '✓' : 'Claim'}</button></div>`).join('')}</div>`;
  }).join('');
  const storm = stormCard(s);
  const bounties = A.activeBounties(s).map((b) => {
    const done = s.bounties.done.includes(b.id);
    const ep = armyPower(b.enemy, { tier: b.tier, attackPct: 0, defensePct: 0, hpPct: 0 });
    const resetAt = (A.bountyWindow(s, b.window) + 1) * (b.window === '8h' ? 8 * 3600000 : 86400000);
    return `<div class="tile-card ${done ? 'claimed' : ''}"><h4>${esc(b.name)} <span class="tag">${b.window}</span></h4><div class="meta">Enemy power ${fmtNum(ep)} · ⚡${b.stamina}</div>${chips(b.reward)}
      <div class="meta">Rotates in <b data-until="${resetAt}">${fmtTime((resetAt - s.now) / 1000)}</b></div>
      <button class="btn sm" data-act="bounty" data-v="${b.id}" ${done ? 'disabled' : ''}>${done ? '✓ Done' : 'Hunt'}</button></div>`;
  }).join('');
  const th = E.thermal(s), sg = E.surgeAt(s);
  return pane(ui, `Events`, `Timed events, bounties and the next surge.`, `
    ${storm}
    <div class="card"><h3>Thermal Forecast</h3><div class="meta">${sg ? `${esc(sg.name)} ${sg.active ? 'ACTIVE' : 'incoming'} — demand ×${sg.intensity.toFixed(2)}` : `Next surge in ${fmtTime((E.nextSurgeStart(s) - s.now) / 1000)}`}. Current heat ${th.heat} vs demand ${th.demand}. Surges come every 6h and grow stronger — keep your Magma Core, Thermal Exchangers and Thermal Weave research ahead of them.</div></div>
    <h3 class="sect">Server Events</h3><div class="grid">${battleCard(s)}${evs}</div>
    <h3 class="sect">Bounty Board · 8h & 24h rotations</h3><div class="grid">${bounties}</div>${reportCard(s)}`);
}

// ---------------- Sub-Level Push ----------------
export function sublevelView(s: GameState, ui: UiState): string { return sublevelScreen(s, ui, 'base'); }
export { squadModal, rewardModal } from './sublevel';

function reportCard(s: GameState) {
  const r = s.reports?.[0];
  if (!r) return '';
  return `<div class="card mt"><h3>Last battle · ${linkCoords(r.title)}</h3><div class="report"><div class="${r.won ? 'win' : 'loss'}">${r.won ? 'VICTORY' : 'DEFEAT'} in ${r.battle.rounds.length} rounds · power ${fmtNum(r.battle.attackerPower)} vs ${fmtNum(r.battle.defenderPower)}</div></div><button class="btn sm mt" data-act="reportview" data-v="${r.id}">Read report</button></div>`;
}


export function heroesView(s: GameState, ui: UiState): string {
  const tut = !s.tutorial.done && P.TUTORIAL[s.tutorial.step]?.target === 'recruit-silver';
  return heroesScreen(s, ui.selectedHero, !!ui.heroDetail, tut);
}

/** Sonar Beacon drawer: the Relic Key recruitment that used to sit on top of the hero screen. */
export function beaconModal(s: GameState, ui: UiState) {
  const odds = (k: 'silver' | 'gold') => `${Math.round(KEY_ODDS[k].rare * 1000) / 10}% Rare · ${Math.round(KEY_ODDS[k].epic * 1000) / 10}% Epic · ${Math.round(KEY_ODDS[k].mythic * 1000) / 10}% Mythic`;
  return `<div class="beacon"><h2>📡 Sonar Beacon</h2><p class="sub">Ping the abyss with Relic Keys to recruit new commanders. Published odds and pity below.</p>
    <div class="recruit-row">
      <div class="card key silver"><h3>Silver Relic Key · ${s.silverKeys}</h3><div class="meta">${odds('silver')}</div><div class="meta">Epic guaranteed every ${PITY.silverEpic} · ${s.pity.silverEpic}/${PITY.silverEpic}</div>
        <div class="row-flex mt"><button class="btn big${tutClass(ui, s, 'recruit-silver')}" data-act="recruit" data-v="silver" data-n="1" ${s.silverKeys ? '' : 'disabled'}>Recruit ×1</button><button class="btn big" data-act="recruit" data-v="silver" data-n="10" ${s.silverKeys >= 10 ? '' : 'disabled'}>×10</button>
        ${P.beaconFreeReady(s) ? '<button class="btn glow big" data-act="beaconfree">Free daily key</button>' : ''}</div></div>
      <div class="card key gold"><h3>Gold Relic Key · ${s.goldKeys}</h3><div class="meta">${odds('gold')}</div><div class="meta">Mythic guaranteed by pull ${PITY.goldMythic} · ${s.pity.goldMythic}/${PITY.goldMythic}</div>
        <div class="row-flex mt"><button class="btn glow big" data-act="recruit" data-v="gold" data-n="1" ${s.goldKeys ? '' : 'disabled'}>Recruit ×1</button><button class="btn glow big" data-act="recruit" data-v="gold" data-n="10" ${s.goldKeys >= 10 ? '' : 'disabled'}>×10</button>
        <button class="btn ghost big" data-act="gotostore" data-v="heroes">Get keys</button></div></div></div></div>`;
}

// ---------------- Covenant & leaderboards ----------------
/** Leaderboards and the Crucible: two cards, shown under the Covenant hub's Rankings and Crucible tabs. */
function rankingsHtml(s: GameState, ui: UiState): { board: string; crucible: string } {
  const you = { power: A.totalPower(s), magmacore: E.magmaCoreLevel(s), crucible: s.crucible.rating };
  const lb = leaderboard(s, ui.board, you);
  const fmtV = (v: number) => (ui.board === 'magmacore' ? `Lv ${v}` : fmtNum(v));
  const rows = lb.rows.slice(0, 10).concat(lb.yourRank > 10 ? [lb.rows[lb.yourRank - 1]] : []);
  const live = ui.net?.boards[ui.board];
  const liveTable = live ? `<table class="board">${live.rows.slice(0, 10).concat(live.you && live.you.rank > 10 ? [live.you] : []).map((r) => `<tr class="${r.you ? 'you' : ''}"><td>#${r.rank}</td><td>${esc(r.name)}${r.you ? ' (you)' : ''}</td><td></td><td>${fmtV(r.value)}</td></tr>`).join('') || '<tr><td class="meta">No ranked players yet</td></tr>'}</table>
      <div class="meta mt">Live server ranking${live.you ? ` · your rank <b>#${live.you.rank}</b>` : ''}</div>` : '';
  return { board: `<div class="card"><h3>Leaderboards</h3>
      <div class="store-cats">${(['power', 'magmacore', 'crucible'] as Board[]).map((b) => `<button data-act="board" data-v="${b}" class="${ui.board === b ? 'active' : ''}">${b === 'power' ? 'Global Power' : b === 'magmacore' ? 'Magma Core Level' : 'Crucible Rating'}</button>`).join('')}</div>
      ${liveTable || `<table class="board">${rows.map((r) => `<tr class="${(r as { you?: boolean }).you ? 'you' : ''}"><td>#${r.rank}</td><td>${esc(r.name)}</td><td>${r.covenant ? `[${r.covenant}]` : ''}</td><td>${fmtV(r.value)}</td></tr>`).join('')}</table>
      <div class="meta mt">Your rank: <b>#${lb.yourRank}</b>${lb.nextGap ? ` · ${fmtV(lb.nextGap)} more to pass #${lb.yourRank - 1}` : ''}</div>`}</div>`,
    crucible: `<div class="card"><h3>Abyssal Crucible · ${Ar.attemptsLeft(s)} challenge${Ar.attemptsLeft(s) === 1 ? '' : 's'} left</h3><p class="meta">${esc(Ar.TIERS[Ar.tierOf(s.crucible.rating)].name)} · rating ${fmtNum(s.crucible.rating)}. Ranked 5v5 hero duels against other commanders' defense squads, in Trench Ops.</p>
      <button class="btn glow sm" data-act="gocrucible">Open the Crucible</button>
      ${reportCard(s)}</div>` };
}
export function covenantView(s: GameState, ui: UiState): string {
  const r = rankingsHtml(s, ui);
  if (ui.net) return pane(ui, 'Covenant & Rankings', '', `${realCovenantPanel(s, ui)}<div class="two-col"><div>${r.board}</div><div>${r.crucible}</div></div>`);
  return covenantScreen(s, ui, r.board, r.crucible);
}

/** Server mode: your real Covenant (or the list to join / found one) and chat. */
function realCovenantPanel(s: GameState, ui: UiState): string {
  const net = ui.net!, a = net.covenants;
  let left: string;
  if (!a) left = '<div class="card"><p class="meta">Loading Covenants…</p></div>';
  else if (a.mine) {
    const m = a.mine;
    left = `<div class="card"><h3>[${esc(m.tag)}] ${esc(m.name)} · ${m.members}/${m.max}</h3>${m.description ? `<p class="meta">${esc(m.description)}</p>` : ''}
      <table class="board">${m.roster.map((r) => `<tr class="${r.you ? 'you' : ''}"><td>${r.role === 'leader' ? crownIcon : r.role === 'officer' ? '★' : ''}</td><td>${esc(r.name)}${r.you ? ' (you)' : ''}</td><td>Lv ${r.magmacore}</td><td>${fmtNum(r.power)}</td></tr>`).join('')}</table>
      <p class="meta mt">Covenant members can't raid each other. Help timers still come from your crew.</p>
      <button class="btn sm glow mt" data-act="gosys" data-v="surge">Benthic Surge</button> <button class="btn sm ghost mt" data-act="netcovleave">Leave Covenant</button></div>`;
  } else {
    left = `<div class="card"><h3>Join a Covenant</h3>${a.open.map((g) => `<div class="quest"><div class="grow"><b>[${esc(g.tag)}] ${esc(g.name)}</b> <span class="meta">${g.members}/${g.max} members</span>${g.description ? `<div class="meta">${esc(g.description)}</div>` : ''}</div><button class="btn sm" data-act="netcovjoin" data-v="${g.id}">Join</button></div>`).join('') || '<p class="meta">No open Covenants yet: found the first one!</p>'}
      <h3 class="mt">Found a Covenant · 500 <i class="cry" aria-hidden="true"></i></h3>
      <div class="row-flex"><input class="txt grow" data-input="f-covname" maxlength="24" placeholder="Covenant name" value="${esc(ui.forms.covName)}"><input class="txt" style="width:80px" data-input="f-covtag" maxlength="4" placeholder="TAG" value="${esc(ui.forms.covTag)}"></div>
      <button class="btn mt" data-act="netcovcreate" ${s.crystals < 500 ? 'disabled' : ''}>Found Covenant</button></div>`;
  }
  const c = net.chat;
  const canCovenant = !!a?.mine;
  // SYSTEM: game dispatches (raids, battle results, builds) rather than player chat.
  const sysMsgs = s.log.slice(0, 40).map((l) => `<div class="chat-msg sys"><div class="chat-head"><b>SYSTEM</b> <span class="meta">${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div><div>${withItemIcons(linkCoords(l.text))}</div></div>`).join('');
  const msgs = c.messages.map((m) => `<div class="chat-msg ${m.you ? 'you' : ''}"><div class="chat-head"><b>${esc(m.name)}</b>${m.tag ? ` <span class="meta">[${esc(m.tag)}]</span>` : ''} <span class="meta">${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      ${m.you ? '' : `<span class="grow"></span><button class="link" data-act="chatreport" data-v="${m.id}" data-sender="${m.senderId}" title="Report">⚑</button><button class="link" data-act="chatblock" data-v="${m.senderId}" title="Block">🚫</button>`}</div><div class="chat-text">${withItemIcons(linkCoords(m.text))}</div></div>`).join('') || '<p class="meta">No messages yet. Say hello!</p>';
  const chat = `<div class="card chat"><h3>Chat</h3><div class="store-cats"><button data-act="chatchan" data-v="world" class="${c.channel === 'world' ? 'active' : ''}">WORLD</button><button data-act="chatchan" data-v="pact" class="${c.channel === 'pact' ? 'active' : ''}" ${canCovenant ? '' : 'disabled'}>COVENANT</button><button data-act="chatchan" data-v="system" class="${c.channel === 'system' ? 'active' : ''}">SYSTEM</button></div>
    <div class="chat-log">${c.channel === 'system' ? sysMsgs : msgs}</div>
    ${c.channel === 'system' ? '<p class="meta mt">System dispatches from your dome. Read only.</p>' : `<div class="row-flex mt"><input class="txt grow" data-input="f-chat" maxlength="200" placeholder="Message (be kind — reports are reviewed)" value="${esc(ui.forms.chat)}"><button class="btn sm" data-act="chatsend">Send</button></div>`}</div>`;
  return `<p class="sub">Playing online as <b>${esc(s.commander)}</b>${s.pact ? ` · [${esc(s.pact.tag)}] ${esc(s.pact.name)}` : ''} · change your name in ⚙ Settings.</p><div class="two-col">${left}${chat}</div>`;
}


// ---------------- Raids (PvP) ----------------
export function raidsView(s: GameState, ui: UiState): string {
  const targets = V.pvpTargets(s);
  const sel = targets.find((t) => t.id === ui.selectedTarget) ?? null;
  const prot = G.veiled(s), newcomer = prot && s.pvp.veilKind === 'newcomer';
  const status = `<div class="card gv-card"><h3>Dome Defense</h3>${veilStatus(s, true)}<dl class="kv">
    <dt>Home garrison</dt><dd>${fmtNum(squadSize(s.troops))} · ⚔ ${fmtNum(A.homePower(s))}</dd>
    <dt>Habitat wall bonus</dt><dd>+${(E.level(s, 'dome') * 1.5).toFixed(1)}% DEF</dd>
    <dt>Vault-protected</dt><dd>${fmtNum(E.vaultProtected(s))} of each resource</dd>
    <dt>Infirmary</dt><dd>${squadSize(s.wounded)}/${E.hospitalCap(s)}</dd></dl>
    <p class="meta mt">${prot ? `Scouting or attacking another Commander shatters your ${newcomer ? 'Newcomer ' : ''}Ghost Veil and starts a ${G.VEIL_COOLDOWN_MIN}-minute cooldown. Monster hunts, Stranded Pods and Covenant Hunts do not.` : `Losing a defense raises a ${G.EMERGENCY_VEIL_MIN}-minute Emergency Ghost Veil. Raiders take 25% of unprotected resources.`}</p>
    <div class="row-flex mt"><button class="btn sm" data-act="veil">${veilIcon()} Ghost Veil · ${G.veilsOwned(s)} in inventory</button><button class="btn sm ghost" data-act="gotostore" data-v="veils">Packs</button></div></div>`;
  const list = targets.map((t) => {
    const sc = V.isScouted(s, t.id);
    const ep = armyPower(t.squad, t.defense);
    return `<button class="hero-card target ${sel?.id === t.id ? 'sel' : ''}" data-act="seltarget" data-v="${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.magmacore / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> <span class="meta">[${t.covenant}]</span>${Wd.isRogue(s, t.name) ? `<span class="rogue-tag">${predatorIcon}Rogue</span>` : ''}<div class="meta">Magma Core Lv ${t.magmacore} · ${fmtTime(E.marchTravel(s, V.raidTravelSeconds(s, t)))} away</div>
      <div class="meta">${t.veiled ? `<span class="gv-tag">${veilIcon()}Ghost Veil · ${veilTimer(s, t.veilUntil)}</span>` : sc ? `⚔ ${fmtNum(ep)} · loot ~${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (t.loot[r] ?? 0), 0) * V.RAID_LOOT_PCT * 2)}` : '❔ Unscouted'}</div></div></button>`;
  }).join('') || '<p class="meta">No commanders in range.</p>';
  let detail = '<div class="card"><h3>Pick a target</h3><p class="meta">Scout first: raiding blind is how armies die.</p></div>';
  if (sel) {
    const sc = V.isScouted(s, sel.id);
    detail = `<div class="card"><h3>${esc(sel.name)} [${sel.covenant}]</h3><dl class="kv"><dt>Magma Core</dt><dd>Lv ${sel.magmacore} · ${esc(domeName(sel.magmacore))}</dd>
      <dt>Commander power</dt><dd>${fmtNum(sel.power)}</dd>
      ${Wd.isBullying(A.totalPower(s), sel.power) ? `<dt>Far weaker dome</dt><dd class="wd-weak">Plunder cut to ${Math.round(Wd.lootScale(A.totalPower(s), sel.power) * 100)}% · counts toward ${Wd.PREDATOR_TITLE}</dd>` : ''}
      ${sc ? `<dt>Garrison</dt><dd>${TROOP_CLASSES.map((c) => `${sel.squad[c]} ${c}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(armyPower(sel.squad, sel.defense))}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum((sel.loot[r] ?? 0) * V.RAID_LOOT_PCT * 2)}</dd>`).join('')}` : '<dt>Garrison</dt><dd>Unknown</dd>'}</dl>
      ${sel.veiled ? veilRivalRow(s, sel.veilUntil) : `<div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scout" data-v="${sel.id}">📡 Scout</button></div>`}<div class="row-flex mt"><button class="btn sm ghost" data-act="vaultvisit" data-v="${esc(sel.id)}|${esc(sel.name)}|${sel.power}">Observation Vault</button></div></div>
      <div class="card mt">${marchComposer(s, ui, { act: 'raid', target: sel.id, reason: sel.veiled ? G.VEIL_BOUNCE : undefined, label: 'Raid', enemyPower: sc ? armyPower(sel.squad, sel.defense) : undefined })}</div>`;
  }
  const real = ui.net ? realRaidPanel(s, ui) : null;
  if (real?.detail) detail = real.detail;
  const hist = s.pvp.history.map((h) => `<div class="quest ${h.won ? 'ready' : ''}"><div class="grow"><b>${h.dir === 'out' ? '⚔ Raided' : 'Defended vs'} ${esc(h.name)}</b> <span class="meta">${h.veil ? G.VEIL_BOUNCE : h.won ? 'WIN' : 'LOSS'}</span></div><span class="meta">${RESOURCE_IDS.reduce((a, r) => a + (h.loot[r] ?? 0), 0) ? `${h.dir === 'out' ? '+' : '−'}${fmtNum(RESOURCE_IDS.reduce((a, r) => a + (h.loot[r] ?? 0), 0))} res` : ''}</span></div>`).join('') || '<p class="meta">No raids yet.</p>';
  return pane(ui, `Raids`, `Raid rival commanders and defend your dome.`, `
    <div class="two-col"><div>${status}<div class="card"><h3>Raid history · ${s.pvp.wins} wins</h3>${hist}</div></div>
    <div>${real?.list ?? ''}<div class="card"><h3>${ui.net ? 'Trench raiders (computer-controlled)' : 'Commanders in range'}</h3><div class="hero-list">${list}</div></div><div id="raid-detail">${detail}</div></div></div>${reportCard(s)}`);
}

/** Server mode: real commanders you can scout and raid. */
function realRaidPanel(s: GameState, ui: UiState): { list: string; detail: string | null } {
  const net = ui.net!;
  const items = net.targets == null ? '<p class="meta">Searching the trench…</p>'
    : net.targets.map((t) => `<button class="hero-card target ${ui.selectedTarget === 'real:' + t.id ? 'sel' : ''}" data-act="seltarget" data-v="real:${t.id}"><div class="tgt-dome t${Math.min(5, Math.ceil(t.magmacore / 5.5))}"></div>
      <div class="grow"><b>${esc(t.name)}</b> ${t.pact ? `<span class="meta">[${esc(t.pact)}]</span>` : ''}<div class="meta">Magma Core Lv ${t.magmacore} · ⚔ ${fmtNum(t.power)} · ${fmtTime(t.travelSec)} away</div>
      <div class="meta">${t.protected ? `<span class="gv-tag">${veilIcon()}Ghost Veil${t.veilUntil ? ` · ${veilTimer(s, t.veilUntil)}` : ''}</span>` : !t.inRange ? 'Out of range (±5 Magma Core levels)' : net.intel[t.id] ? `Scouted · defense ${fmtNum(net.intel[t.id].defensePower)}` : '❔ Unscouted'}</div></div></button>`).join('') || '<p class="meta">No other players yet — invite friends to the trench!</p>';
  const list = `<div class="card"><h3>Real commanders <button class="btn sm ghost" data-act="refreshtargets" style="float:right">↻</button></h3><div class="hero-list">${items}</div></div>`;
  const id = ui.selectedTarget?.startsWith('real:') ? ui.selectedTarget.slice(5) : null;
  const t = id ? net.targets?.find((x) => x.id === id) : null;
  if (!t) return { list, detail: null };
  const intel = net.intel[t.id];
  const blocked = t.protected ? G.VEIL_BOUNCE : !t.inRange ? 'Target is out of range' : undefined;
  const detail = `<div class="card"><h3>${esc(t.name)}${t.pact ? ` [${esc(t.pact)}]` : ''} <span class="pill net online" style="font-size:11px">Player</span></h3><dl class="kv">
      <dt>Magma Core</dt><dd>Lv ${t.magmacore} · ${esc(domeName(t.magmacore))}</dd><dt>Commander power</dt><dd>${fmtNum(t.power)}</dd><dt>Travel</dt><dd>${fmtTime(t.travelSec)} — they will see you coming</dd>
      ${intel ? `<dt>Garrison</dt><dd>${TROOP_CLASSES.map((c) => `${fmtNum(intel.troops[c] ?? 0)} ${TROOPS[c].name}`).join(' · ')}</dd><dt>Defense power</dt><dd>${fmtNum(intel.defensePower)}</dd>
        ${RESOURCE_IDS.map((r) => `<dt>${RESOURCES[r].short} lootable</dt><dd>${fmtNum(intel.lootable[r] ?? 0)}</dd>`).join('')}` : '<dt>Garrison</dt><dd>Unknown — scout first</dd>'}</dl>
      <div class="row-flex mt">${costHtml(s, V.scoutCost(s))}<button class="btn sm ghost" data-act="scoutreal" data-v="${t.id}" ${t.inRange && !t.protected ? '' : 'disabled'}>📡 Scout</button><button class="btn sm ghost" data-act="vaultvisit" data-v="${esc(t.id)}|${esc(t.name)}">Observation Vault</button></div>${t.protected ? veilRivalRow(s, t.veilUntil ?? 0) : ''}</div>
    <div class="card mt">${marchComposer(s, ui, { act: 'raidreal', target: t.id, reason: blocked, label: 'Raid' })}</div>`;
  return { list, detail };
}
const domeName = (o: number) => ['Salvage Pressure Dome', 'Pressurized Brass Habitat', 'Sunken Vault Sanctuary', 'Cobalt Spire Citadel', 'Sovereign Abyssal Metropolis'][Math.min(4, Math.max(0, o <= 5 ? 0 : o <= 10 ? 1 : o <= 15 ? 2 : o <= 20 ? 3 : 4))];

export { gearModal } from './heroui';
export { playbackModal } from './expcov';
