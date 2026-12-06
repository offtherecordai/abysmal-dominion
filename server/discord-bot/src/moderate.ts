/**
 * Message moderation for the Discord server: pure decisions, so they are unit-tested without Discord.
 *
 * Words come from the game's own filter (src/core/moderation.ts) but are matched as whole words here, because
 * deleting a Discord message for "grape" or "Scunthorpe" would be worse than masking it in game chat.
 *  - Slurs and threats: deleted, and the author gets a strike.
 *  - Ordinary swearing: deleted with a friendly note, no strike.
 *  - Scam links, invites, mass mentions, flooding: deleted, strike; an obvious scam is timed out at once.
 * Staff (anyone who can manage messages) are never moderated.
 */
import { BLOCKED, squash } from '../../../src/core/moderation';

export type Rule = 'slur' | 'profanity' | 'scam' | 'invite' | 'mentions' | 'flood' | 'repeat';
export interface Verdict { rule: Rule; strike: boolean; /** Time out at once, whatever the strike count. */ severe?: boolean; note: string }

/** Hate, harassment and self-harm baiting: always a strike. */
const SLURS = new Set(['nigger', 'nigga', 'faggot', 'fag', 'retard', 'rape', 'kys', 'killyourself', 'nazi']);
const PROFANE = new Set(BLOCKED.filter((w) => !SLURS.has(w)));
/** Long, unambiguous slurs are caught even inside other words ("xniggerx"). */
const SUBSTRING = ['nigger', 'nigga', 'faggot', 'killyourself'];
const SUFFIXES = ['', 's', 'es', 'ed', 'er', 'ers', 'ing', 'y', 'in'];

function wordsOf(text: string): string[] {
  // "!" doubles as a leet "i" (sh!t), so it only counts as punctuation at the end of a word.
  const raw = text.split(/[\s.,;:?()[\]{}"'`~*_|<>/\\-]+/).map((w) => w.replace(/!+$/, '')).filter(Boolean);
  const out: string[] = [];
  // Spelled-out words ("k y s", "f.u.c.k") arrive as runs of single characters: join each run.
  let run = '';
  for (const w of raw) {
    if (w.length === 1) { run += w; continue; }
    if (run.length > 1) out.push(run);
    run = '';
    out.push(w);
  }
  if (run.length > 1) out.push(run);
  return out.map(squash).filter(Boolean);
}
const hit = (word: string, set: Set<string>) => [...set].some((b) => SUFFIXES.some((s) => word === b + s));

export function badLanguage(text: string): 'slur' | 'profanity' | null {
  const words = wordsOf(text);
  const flat = squash(text);
  if (SUBSTRING.some((s) => flat.includes(s)) || words.some((w) => hit(w, SLURS))) return 'slur';
  if (words.some((w) => hit(w, PROFANE))) return 'profanity';
  return null;
}

/** Free-Nitro and fake-Steam phishing: the wording and the look-alike domains these scams use. */
const SCAM_TEXT = /\b(free\s+(discord\s+)?nitro|nitro\s+(for\s+)?free|steam\s+gift|gift\s+for\s+you.{0,40}https?:|airdrop|claim\s+your\s+(prize|reward|gift))\b/i;
const SCAM_HOST = /\b(?:https?:\/\/)?(?:[\w-]+\.)*(?:d[il1]sc[o0]r[dcl]?[-.]?(?:gift|nitro|app)[\w-]*|dlscord|disc[o0]rcl|discordgift|discord-?nitro|steamcommun[il1]ty|steamcomnunity|stearncommunity)\.[a-z]{2,}/i;
const REAL_DISCORD = /\b(?:discord\.com|discord\.gg|discordapp\.com|discord\.media)\b/i;
const INVITE = /\b(?:discord(?:app)?\.(?:gg|com\/invite|io|me|li)|dsc\.gg|invite\.gg)\/[\w-]+/i;

export interface MessageFacts { text: string; mentions: number; mentionsEveryone: boolean; hasLink: boolean; staff: boolean }

/** The rule a message breaks on its own (flooding needs history: see FloodTracker). */
export function judge(m: MessageFacts): Verdict | null {
  if (m.staff) return null;
  const host = SCAM_HOST.exec(m.text)?.[0];
  if ((host && !REAL_DISCORD.test(host)) || (SCAM_TEXT.test(m.text) && /https?:\/\//i.test(m.text)) || (m.mentionsEveryone && m.hasLink)) {
    return { rule: 'scam', strike: true, severe: true, note: 'That looks like a scam link, so it was removed.' };
  }
  const lang = badLanguage(m.text);
  if (lang === 'slur') return { rule: 'slur', strike: true, note: 'Slurs and harassment are not allowed here.' };
  if (INVITE.test(m.text)) return { rule: 'invite', strike: true, note: 'Invites to other servers are not allowed.' };
  if (m.mentions > 5) return { rule: 'mentions', strike: true, note: 'Please do not mass-mention people.' };
  if (lang === 'profanity') return { rule: 'profanity', strike: false, note: 'Please keep it clean: that message was removed.' };
  return null;
}

/** Per-author message history for flooding and copy-paste spam. */
export class FloodTracker {
  private seen = new Map<string, { at: number; text: string }[]>();
  constructor(private readonly burst = 5, private readonly burstMs = 7_000, private readonly repeats = 3, private readonly repeatMs = 60_000) {}
  check(author: string, text: string, now: number): Verdict | null {
    const list = (this.seen.get(author) ?? []).filter((x) => now - x.at < this.repeatMs);
    list.push({ at: now, text: text.trim().toLowerCase() });
    this.seen.set(author, list);
    if (list.filter((x) => now - x.at < this.burstMs).length >= this.burst) return { rule: 'flood', strike: true, note: 'Slow down a little: too many messages at once.' };
    const t = list[list.length - 1].text;
    if (t.length >= 3 && list.filter((x) => x.text === t).length >= this.repeats) return { rule: 'repeat', strike: true, note: 'Please do not post the same message again and again.' };
    return null;
  }
  /** Forget authors who have been quiet (keeps memory flat on a busy server). */
  sweep(now: number) { for (const [k, v] of this.seen) if (!v.some((x) => now - x.at < this.repeatMs)) this.seen.delete(k); }
}

export const STRIKE_WINDOW_MS = 24 * 3600_000;
/** What a strike leads to, given how many the author now has in the last 24 hours. */
export function penalty(strikes: number, severe = false): { timeoutMs: number; label: string } {
  if (severe || strikes >= 3) return { timeoutMs: 3600_000, label: '1 hour timeout' };
  if (strikes === 2) return { timeoutMs: 10 * 60_000, label: '10 minute timeout' };
  return { timeoutMs: 0, label: 'warning' };
}
