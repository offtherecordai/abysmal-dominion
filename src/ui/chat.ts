// Chat: the persistent mini-chat bar above the bottom navigation, and the full chat it opens.
// Three channels: Universe (everyone), Covenant and Private. A line that @mentions you, and any new Private
// message, makes the bar pulse purple until that channel is viewed. Server play reads the real channels
// (ad_chat_peek / ad_chat_list); offline play simulates the Universe, your Covenant's members and the odd
// private message, so the bar is never empty.
import { renderReportTokens } from './mail';
import type { GameState } from '../core/state';
import * as C from '../core/covenant';
import { totalPower } from '../core/actions';
import { esc, withItemIcons } from './html';
import { linkCoords } from './coords';
import { avatarHtml } from './avatar';
import { ownAvatar } from '../core/avatar';
import type { ChatChan, ChatMsg, ChatUi, UiState } from './types';

export const CHANNELS: readonly ChatChan[] = ['world', 'pact', 'private'];
export const CHANNEL_NAME: Record<ChatChan | 'system', string> = { world: 'UNIVERSE', pact: 'COVENANT', private: 'PRIVATE', system: 'SYSTEM' };
const CHANNEL_ICON: Record<ChatChan, string> = {
  world: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  pact: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/></svg>',
  private: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
};

const SEEN_KEY = 'ad.chat.seen';
export function newChatUi(): ChatUi {
  // A first run starts with everything read, so simulated history does not greet the player with a pulse.
  const t0 = Date.now() - 60_000;
  let seen: Record<ChatChan, number> = { world: t0, pact: t0, private: t0 };
  try { seen = { ...seen, ...JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') }; } catch { /* first run */ }
  return { bar: 'world', open: false, channel: 'pact', feeds: { world: [], pact: [], private: [] }, seen, to: null, sent: { world: [], pact: [], private: [] } };
}
/** The chat state, created on first use (screens built for tests carry no chat yet). */
const cu = (ui: UiState): ChatUi => (ui.chat ??= newChatUi());
/** Mark a channel read up to now (its purple pulse clears). */
export function markSeen(c: ChatUi, ch: ChatChan, at: number) {
  if (c.seen[ch] >= at) return;
  c.seen[ch] = at;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(c.seen)); } catch { /* private mode */ }
}

/** Does this line call you out? An @mention of your commander name, or any Private message sent to you. */
export function mentionsYou(s: GameState, ch: ChatChan, m: ChatMsg): boolean {
  if (m.you) return false;
  if (ch === 'private') return true;
  const me = s.commander.trim().toLowerCase();
  return !!me && m.text.toLowerCase().includes(`@${me}`);
}
/** Channels holding an unread line that mentions you. */
export function unreadMentions(s: GameState, ui: UiState): Set<ChatChan> {
  const out = new Set<ChatChan>();
  for (const ch of CHANNELS) if (feed(s, ui, ch).some((m) => m.at > cu(ui).seen[ch] && mentionsYou(s, ch, m))) out.add(ch);
  return out;
}

// ---------------- Offline: the simulated channels ----------------
const FIRST = ['Kael', 'Brin', 'Odessa', 'Thane', 'Mirel', 'Calder', 'Yara', 'Dex', 'Sorrel', 'Vance', 'Ione', 'Jask', 'Rhea', 'Tor', 'Lyss', 'Pike'];
const LAST = ['Saltmere', 'Hullbright', 'Ventis', 'Coral', 'Drift', 'Ironreef', 'Murk', 'Kelpwood'];
const TAGS = ['ABY', 'TDE', 'KRK', 'NAU', 'DPX', 'VNT', 'SUB', 'LMN'];
const WORLD_LINES = ['Anyone seen a Leviathan near the vents?', 'Kraken rally at 9 tonight, all welcome', 'Magma Core 12 finally done', 'Which hero leads best on defense?', 'Benthic Surge starts soon, stock up on Oxygen', 'Sunken Citadel looks quiet today', 'Selling nothing, just saying hi from the Shelf', 'GG to whoever took the Relic Beacon', 'Tip: dredge before the Calm ends', 'Who runs the Silent Tide badge in your Covenant?'];
const PACT_LINES = ['Rally on the Kraken in 5, join up', 'Gifts are ready, claim them', 'Upgrade the Sonar Pylons please', 'Need reinforcements at home, anyone close?', 'Abyssal Crucible opens soon, set your lineup', 'Nice dredge haul today team', 'Who can help with the Directive pods?', 'Shields up before the Surge'];
const DM_LINES = ['Hey, want to swap reinforcements tonight?', 'Thanks for the help on the rally!', 'Your fleet is strong, join our hunts sometime', 'Can you cover my Dome for an hour?'];
const MENTION_LINES = ['@{you} can you join the rally?', '@{you} nice work on the Kraken', '@{you} your Dome needs reinforcements', 'Ping @{you}: the gifts are up'];

function h32(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}
const SLOT: Record<ChatChan, number> = { world: 75_000, pact: 140_000, private: 1_500_000 };
/** The last few simulated lines of one channel: deterministic per time slot, so re-renders never reshuffle them. */
export function offlineFeed(s: GameState, ch: ChatChan): ChatMsg[] {
  if (ch === 'pact' && !C.inCovenant(s)) return [];
  const members = ch === 'world' ? [] : C.covMembers(s, totalPower(s));
  const slot = SLOT[ch], last = Math.floor(s.now / slot), out: ChatMsg[] = [];
  for (let i = last - 14; i <= last; i++) {
    const h = h32(`${ch}:${i}`);
    if (h % 100 < (ch === 'private' ? 55 : 30)) continue; // quiet slots keep the feed uneven
    const mention = ch !== 'private' && h % 17 === 0;
    let name: string, tag: string, id: string;
    if (members.length) { const m = members[h32(`${ch}:${i}:who`) % members.length]; name = m.name; tag = s.covenant.tag; id = m.id; }
    else { name = `${FIRST[h % FIRST.length]} ${LAST[(h >>> 5) % LAST.length]}`; tag = TAGS[(h >>> 9) % TAGS.length]; id = `w:${name}`; }
    const pool = mention ? MENTION_LINES : ch === 'world' ? WORLD_LINES : ch === 'pact' ? PACT_LINES : DM_LINES;
    const text = pool[h32(`${ch}:${i}:line`) % pool.length].replace('{you}', s.commander);
    // Offline sandbox chatter is generated: every line is marked NPC so nobody mistakes it for a real commander.
    out.push({ id: `${ch}${i}`, senderId: id, name, tag, text, at: i * slot + (h % (slot / 2)), you: false, peer: ch === 'private' ? { id, name } : undefined, npc: true });
  }
  return out;
}

/** One channel's lines, oldest first. */
export function feed(s: GameState, ui: UiState, ch: ChatChan): ChatMsg[] {
  if (ui.net) return ch === 'pact' && !ui.net.covenants?.mine && !s.pact?.id ? [] : cu(ui).feeds[ch];
  return [...offlineFeed(s, ch), ...cu(ui).sent[ch]].sort((a, b) => a.at - b.at);
}

/** Who a Private message goes to: the commander picked with ✉, else the last one you talked with. */
export function privatePeer(s: GameState, ui: UiState): { id: string; name: string } | null {
  return cu(ui).to ?? [...feed(s, ui, 'private')].reverse().find((m) => m.peer)?.peer ?? null;
}

/** Text with @mentions in purple (brighter when the mention is you), item icons and tappable coordinates. */
export function chatText(s: GameState, text: string): string {
  let html = renderReportTokens(withItemIcons(linkCoords(text)));
  const me = esc(s.commander.trim());
  if (me) html = html.replace(new RegExp(`@${me.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gi'), (m) => `<b class="mention you">${m}</b>`);
  return html.replace(/(^|[^\w>])@([\p{L}\p{N}_]+)/gu, (_all, pre: string, w: string) => `${pre}<b class="mention">@${w}</b>`);
}

// ---------------- The mini-chat bar ----------------
/** Screens that keep the bar: the Dome, the Trench and every list screen and overlay. Event modes are full screen. */
export const miniChatShown = (s: GameState, ui: UiState) => ui.tab !== 'events' && !cu(ui).open
  && !(ui.tab === 'covenant' && (ui.covTop ?? 'chat') === 'chat' && (ui.net ? !!ui.net.covenants?.mine || !!s.pact?.id : C.inCovenant(s)));

export function miniChat(s: GameState, ui: UiState): string {
  if (!miniChatShown(s, ui)) return '';
  const ch = cu(ui).bar, lines = feed(s, ui, ch).slice(-2), pings = unreadMentions(s, ui);
  const preview = lines.length ? lines.map((m) => `<span class="mc-line${mentionsYou(s, ch, m) && m.at > cu(ui).seen[ch] ? ' ping' : ''}">${m.npc ? '<i class="npc-tag">NPC</i>' : ''}<b>${esc(m.you ? s.commander : m.name)}</b>${m.tag ? `<i>[${esc(m.tag)}]</i>` : ''}<span class="mc-snip">${chatText(s, m.text)}</span></span>`).join('')
    : `<span class="mc-line mc-empty">${ch === 'pact' ? 'Join a Covenant to chat with your team' : ch === 'private' ? 'No private messages yet' : 'Say hello to the Universe'}</span>`;
  const dots = CHANNELS.map((c) => `<button class="mc-dot${c === ch ? ' on' : ''}${pings.has(c) ? ' ping' : ''}" data-act="chatbar" data-v="${c}" aria-label="${CHANNEL_NAME[c]}" title="${CHANNEL_NAME[c]}"></button>`).join('');
  return `<div class="mchat${pings.has(ch) ? ' ping' : ''}${pings.size ? ' any-ping' : ''}" data-swipe="mchat">
    <button class="mc-body" data-act="chatopen" aria-label="Open ${CHANNEL_NAME[ch]} chat"><span class="mc-ico">${CHANNEL_ICON[ch]}<small>${CHANNEL_NAME[ch]}</small></span><span class="mc-lines">${preview}</span></button>
    <div class="mc-dots">${dots}</div></div>`;
}

// ---------------- The full chat ----------------
const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** The full chat: channel pills, the feed and the input. Used by Covenant > Chat and the drawer the bar opens. */
export function chatPanel(s: GameState, ui: UiState): string {
  const c = cu(ui), cur = c.channel, net = !!ui.net;
  const canCovenant = net ? !!ui.net!.covenants?.mine || !!s.pact?.id : C.inCovenant(s);
  const pings = unreadMentions(s, ui);
  const pills = ([...CHANNELS, 'system'] as const).map((k) => `<button data-act="chatchan" data-v="${k}" class="${cur === k ? 'on' : ''}${k !== 'system' && pings.has(k) && cur !== k ? ' ping' : ''}" ${k === 'pact' && !canCovenant ? 'disabled' : ''}>${CHANNEL_NAME[k]}</button>`).join('');
  let log: string;
  if (cur === 'system') log = s.log.slice(0, 40).map((l) => `<div class="chat-msg sys"><div class="chat-head"><b>SYSTEM</b> <span class="meta">${time(l.at)}</span></div><div>${withItemIcons(linkCoords(l.text))}</div></div>`).join('');
  else {
    const list = feed(s, ui, cur);
    log = list.map((m) => {
      if (m.cheer) return `<div class="chat-msg ccheer" role="status"><i class="cb-glow" aria-hidden="true"></i><span class="cb-text">${chatText(s, m.text)}</span><span class="meta">${time(m.at)}</span></div>`;
      const ping = mentionsYou(s, cur, m);
      const who = m.you ? s.commander : m.name;
      const thread = cur === 'private' && m.peer ? `<span class="meta">${m.you ? '→ ' : ''}${esc(m.you ? m.peer.name : '')}</span>` : '';
      const tools = m.you ? '' : `<span class="grow"></span>${cur === 'private' || !net ? '' : `<button class="link" data-act="chatdm" data-v="${esc(m.senderId)}" data-p="${esc(m.name)}" title="Message privately" aria-label="Message privately">✉</button>`}${net ? `<button class="link" data-act="chatreport" data-v="${m.id}" data-sender="${m.senderId}" title="Report" aria-label="Report">⚑</button><button class="link" data-act="chatblock" data-v="${m.senderId}" title="Block" aria-label="Block">⊘</button>` : ''}`;
      return `<div class="chat-msg ${m.you ? 'you' : ''}${ping ? ' ping' : ''}${m.npc ? ' npc' : ''}">${avatarHtml(m.you ? ownAvatar(s) : m.avatar, who, 'ava-s')}<div class="chat-b"><div class="chat-head">${m.npc ? '<i class="npc-tag" title="Generated crew for the offline sandbox, not a real commander">NPC</i>' : ''}<b>${esc(who)}</b>${m.tag ? ` <span class="ctag">[${esc(m.tag)}]</span>` : ''} <span class="meta">${time(m.at)}</span>${thread}${tools}</div><div class="chat-text">${chatText(s, m.text)}</div></div></div>`;
    }).join('') || `<p class="meta chat-empty">${cur === 'private' ? 'Tap ✉ on anyone’s message to talk privately' : 'No messages yet'}</p>`;
  }
  const lastPeer = cur === 'private' ? privatePeer(s, ui) : null;
  const input = cur === 'system' ? '' : cur === 'private' && !lastPeer ? ''
    : `${cur === 'private' ? `<div class="chat-to">To <b>${esc(lastPeer!.name)}</b>${c.to ? '<button class="link" data-act="chatto" aria-label="Clear">×</button>' : ''}</div>` : ''}<div class="chat-in"><input class="txt grow" data-input="f-chat" maxlength="200" placeholder="Message ${CHANNEL_NAME[cur].toLowerCase()}…" value="${esc(ui.forms.chat ?? '')}"><button class="btn sm glow" data-act="chatsend">SEND</button></div>`;
  return `<div class="rk-pills chat-pills">${pills}</div><div class="chat-log chat-fill">${log}</div>${input}`;
}

/** The full chat as a drawer over any screen (opened from the mini-chat bar). */
export function chatDrawer(s: GameState, ui: UiState): string {
  if (!cu(ui).open) return '';
  return `<div class="chat-drawer" role="dialog" aria-label="Chat"><div class="cd-head"><b>CHAT</b><button class="x" data-act="chatclose" aria-label="Close">×</button></div>${chatPanel(s, ui)}</div>`;
}
