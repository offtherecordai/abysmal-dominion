/**
 * The Mail inbox: four icon tabs (System, Battle Reports, Dredging, Covenant) and one READ & CLAIM ALL. Battle
 * Reports open the Battle Log, which now starts with a scannable card: the verdict, both sides, the loot, each hero's
 * share of the damage and the skills it fired, the troop summary, and a SHARE TO COVENANT CHAT button.
 */
import { HERO_BY_ID } from '../data/heroes';
import { TROOPS, TROOP_CLASSES, squadSize } from '../data/troops';
import { fmtCompact, fmtNum } from '../core/format';
import type { CombatReport } from '../core/reports';
import type { GameState } from '../core/state';
import { pendingMail } from '../platform/liveops';
import { CLASS_COLOR, heroPortrait } from './art';
import { rIcons } from './compact';
import { esc } from './html';

export type MailTab = 'system' | 'battle' | 'dredge' | 'covenant';
const ICON: Record<MailTab, string> = {
  system: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  battle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l7-7M14 4h6v6L10 20H4v-6z"/></svg>',
  dredge: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v10M7 8l5 5 5-5M4 15c2 3 5 5 8 5s6-2 8-5"/></svg>',
  covenant: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
};
const NAME: Record<MailTab, string> = { system: 'System', battle: 'Battle Reports', dredge: 'Dredging', covenant: 'Covenant' };
const COV = /Covenant|Kraken|Showdown|Trench vs Trench|rally|Rally|Honor|\[[A-Z]{2,4}\]|Bastion|Pylon|Lord Abyss/;
const DREDGE = /Dredg|haul|Strata Pocket|Salvage/;
const ago = (s: GameState, at: number) => { const m = Math.floor((s.now - at) / 60000); return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`; };
const isDredge = (r: CombatReport) => r.kind === 'gather' || r.kind === 'contest';

/** What each tab holds. Log lines are sorted into the tab they talk about. */
function mailOf(s: GameState) {
  const reports = s.reports ?? [];
  const lines = (s.log ?? []).slice(-60).reverse();
  const cov = lines.filter((l) => COV.test(l.text)), dredge = lines.filter((l) => !COV.test(l.text) && DREDGE.test(l.text));
  const sys = lines.filter((l) => !COV.test(l.text) && !DREDGE.test(l.text)).slice(0, 20);
  return { mail: pendingMail(s), battle: reports.filter((r) => !isDredge(r)), dredgeReports: reports.filter(isDredge), dredge: dredge.slice(0, 20), cov: cov.slice(0, 25), sys };
}
export function mailUnread(s: GameState): number { return pendingMail(s).length + (s.reports ?? []).filter((r) => !r.read).length; }

export function mailModal(s: GameState, tab: MailTab): string {
  const m = mailOf(s);
  const count: Record<MailTab, number> = { system: m.mail.length, battle: m.battle.filter((r) => !r.read).length, dredge: m.dredgeReports.filter((r) => !r.read).length, covenant: 0 };
  const tabs = (Object.keys(NAME) as MailTab[]).map((k) => `<button class="ml-tab${tab === k ? ' on' : ''}" data-act="mailtab" data-v="${k}" aria-label="${NAME[k]}"><span>${ICON[k]}</span><small>${NAME[k]}</small>${count[k] ? `<i class="dot">${count[k]}</i>` : ''}</button>`).join('');
  const line = (l: { at: number; text: string }) => `<div class="ml-line"><span class="grow">${esc(l.text)}</span><small>${ago(s, l.at)}</small></div>`;
  const rep = (r: CombatReport) => `<button class="ml-rep ${r.won ? 'win' : 'loss'}${r.read ? '' : ' unread'}" data-act="reportview" data-v="${r.id}"><b class="ml-v">${r.won ? 'VICTORY' : 'DEFEAT'}</b><span class="grow"><b>${esc(r.title)}</b><small>${ago(s, r.at)} ago${r.loot.length ? '' : ''}</small></span>${r.loot.length ? rIcons(r.loot, 2) : ''}</button>`;
  let body = '';
  if (tab === 'system') body = `${m.mail.map((x) => `<div class="ml-mail"><span class="ml-env">${ICON.system}</span><span class="grow"><b>${esc(x.title)}</b><small>${esc(x.body).slice(0, 90)}</small></span>${rIcons(x.grants, 3)}<button class="btn sm glow" data-act="claimmail" data-v="${esc(x.id)}">CLAIM</button></div>`).join('')}${m.sys.map(line).join('')}`;
  else if (tab === 'battle') body = m.battle.map(rep).join('') || '<p class="meta ml-empty">No battles yet.</p>';
  else if (tab === 'dredge') body = `${m.dredgeReports.map(rep).join('')}${m.dredge.map(line).join('')}` || '<p class="meta ml-empty">No Dredging runs yet.</p>';
  else body = m.cov.map(line).join('') || '<p class="meta ml-empty">Nothing from your Covenant yet.</p>';
  const any = m.mail.length + (s.reports ?? []).filter((r) => !r.read).length;
  return `<div class="ml"><h2>Mail</h2><nav class="ml-tabs">${tabs}</nav><div class="ml-body" data-keep="mail-${tab}">${body}</div>
    <button class="btn glow ml-all" data-act="mailall" ${any ? '' : 'disabled'}>READ &amp; CLAIM ALL${any ? ` · ${any}` : ''}</button></div>`;
}

// ---------------- The scannable Battle Report card ----------------
/** Each hero's share of the damage your side dealt (the lead carries the fleet, then the others), and the skills it fired. */
export function heroShares(r: CombatReport): { id: string; dmg: number; skills: number }[] {
  const b = r.battle, ids = b.heroes ?? [];
  if (!ids.length) return [];
  const dealt = TROOP_CLASSES.reduce((a, c) => a + Math.max(0, (b.defenderStart[c] ?? 0) - (b.defenderEnd[c] ?? 0)) * (TROOPS[c].hp ?? 1), 0);
  const fired = (id: string) => (b.bursts ?? []).filter((x) => x.hero === id).length;
  const w = ids.map((id, i) => (i === 0 ? 0.5 : 0.5 / Math.max(1, ids.length - 1)) * (1 + fired(id) * 0.25));
  const sum = w.reduce((a, x) => a + x, 0) || 1;
  return ids.map((id, i) => ({ id, dmg: Math.round((dealt * w[i]) / sum), skills: fired(id) }));
}
export function reportCard(s: GameState, r: CombatReport): string {
  const b = r.battle, you = `${s.covenant?.id ? `[${esc(s.covenant.tag || s.world.playerPact.tag)}] ` : ''}${esc(s.commander)}`;
  const foe = esc(r.scene?.name ?? r.title.replace(/^.*?(vs|on|at)\s+/i, ''));
  const loot = r.loot.length ? `<div class="bc-loot"><small>LOOT</small>${rIcons(r.loot, 6)}</div>` : '';
  const shares = heroShares(r), top = Math.max(1, ...shares.map((x) => x.dmg));
  const heroes = shares.length ? `<div class="bc-heroes"><small>HERO DAMAGE &amp; SKILLS</small>${shares.map((h) => `<div class="bc-hero">${HERO_BY_ID[h.id] ? heroPortrait(h.id, 'bc-ava') : ''}<span class="bc-bar"><i style="width:${((h.dmg / top) * 100).toFixed(0)}%"></i><b>${fmtCompact(h.dmg)}</b></span><em>${h.skills ? `⚡${h.skills}` : ''}</em></div>`).join('')}</div>` : '';
  const rows = TROOP_CLASSES.filter((c) => (b.attackerStart[c] ?? 0) > 0).map((c) => {
    const wounded = r.damaged[c] ?? 0, lost = r.lost[c] ?? 0, survived = Math.max(0, (b.attackerStart[c] ?? 0) - wounded - lost);
    return `<div class="bc-trow" style="--sc:${CLASS_COLOR[c]}"><b>${esc(TROOPS[c].short)}</b><span class="ok">${fmtNum(survived)}</span><span class="wd">${fmtNum(wounded)}</span><span class="ls">${fmtNum(lost)}</span></div>`;
  }).join('');
  const troops = rows ? `<div class="bc-troops"><div class="bc-trow hd"><b></b><span>Survived</span><span>Wounded</span><span>Lost</span></div>${rows}</div>` : '';
  const share = s.covenant?.id ? `<button class="btn ghost bc-share" data-act="sharereport" data-v="${r.id}">SHARE TO COVENANT CHAT</button>` : '';
  return `<div class="bc ${r.won ? 'win' : 'loss'}"><div class="bc-head"><b>${r.won ? 'VICTORY' : 'DEFEAT'}</b><div class="bc-sides"><span>${you}</span><i>VS</i><span>${foe}</span></div></div>${loot}${heroes}${troops}${share}</div>`;
}
/** The chat token a shared report travels as (rendered back into a clickable card by the chat). */
export function reportToken(r: CombatReport): string {
  const loot = r.loot.length ? `${r.loot.length} reward${r.loot.length === 1 ? '' : 's'}` : `${fmtNum(squadSize(r.battle.attackerStart))} subs`;
  return `[[rpt:${r.id}:${r.won ? 1 : 0}:${encodeURIComponent(r.title.slice(0, 48))}:${encodeURIComponent(loot)}]]`;
}
export const REPORT_TOKEN = /\[\[rpt:([\w-]+):([01]):([^:\]]*):([^\]]*)\]\]/g;
export function renderReportTokens(html: string): string {
  return html.replace(REPORT_TOKEN, (_m, id: string, won: string, title: string, sub: string) =>
    `<button class="chat-rpt ${won === '1' ? 'win' : 'loss'}" data-act="reportview" data-v="${esc(id)}"><b>${won === '1' ? 'VICTORY' : 'DEFEAT'}</b><span>${esc(decodeURIComponent(title))}</span><small>${esc(decodeURIComponent(sub))} · tap to view</small></button>`);
}
