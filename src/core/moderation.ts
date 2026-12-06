/**
 * Text moderation shared by client and server: commander names, Covenant names/tags and chat.
 * A short built-in word list masks the most common abuse; the server also rate-limits and accepts reports.
 */
export const BLOCKED = [
  'fuck', 'shit', 'cunt', 'bitch', 'asshole', 'bastard', 'dick', 'pussy', 'whore', 'slut', 'fag', 'faggot',
  'nigger', 'nigga', 'retard', 'rape', 'nazi', 'kys', 'killyourself',
];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
export const squash = (w: string) => w.toLowerCase().replace(/[0-9@$!]/g, (c) => LEET[c] ?? c).replace(/[^a-z]/g, '');

export const containsBlocked = (text: string) => {
  const flat = squash(text);
  return BLOCKED.some((b) => flat.includes(b));
};

/** Replace blocked words with asterisks, word by word — including words spelled out with spaces ("f u c k"). */
export function maskText(text: string): string {
  const parts = text.split(/(\s+)/);
  const bad = (w: string) => BLOCKED.some((b) => squash(w).includes(b));
  // Runs of single-character tokens are checked as one word.
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].trim().length !== 1) continue;
    let j = i;
    while (j + 2 < parts.length && parts[j + 2].trim().length === 1) j += 2;
    if (j > i && bad(parts.slice(i, j + 1).join(''))) for (let k = i; k <= j; k += 2) parts[k] = '*';
    i = j;
  }
  return parts.map((w) => (w.trim() && bad(w) ? '*'.repeat(Math.max(3, w.length)) : w)).join('');
}

const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();

/** Names: letters (incl. accented Latin), digits, space and _ ' . - — no Unicode property escapes, which Nakama's JS engine lacks. */
export function validName(raw: unknown, min: number, max: number, pattern = /^[A-Za-z0-9\u00C0-\u024F _'.-]+$/): { ok: true; value: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'Enter a name' };
  const v = clean(raw);
  if (v.length < min || v.length > max) return { ok: false, reason: `Use ${min}–${max} characters` };
  if (!pattern.test(v)) return { ok: false, reason: 'Letters, numbers and spaces only' };
  if (containsBlocked(v)) return { ok: false, reason: 'Please choose a different name' };
  return { ok: true, value: v };
}

export const CHAT_MAX = 200;
export function cleanChat(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = clean(raw).slice(0, CHAT_MAX);
  return v ? maskText(v) : null;
}
