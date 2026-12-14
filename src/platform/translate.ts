/**
 * Interface translation for the beta languages. The game builds its screens from English strings; after each render
 * this swaps every on-screen text (and title, aria-label and placeholder) that exactly matches a phrase in the
 * language's table (platform/lang/*.ts). ALL-CAPS labels are matched case-blind and stay in capitals. Names (heroes,
 * Covenants, creatures, commanders) are not in the tables, so they stay as they are. English needs no pass.
 */
import { DE } from './lang/de';
import { ES } from './lang/es';
import { PT } from './lang/pt';
import { getLang, type Lang } from './i18n';

const TABLES: Partial<Record<Lang, Record<string, string>>> = { de: DE, es: ES, pt: PT };
const lower = new Map<Lang, Map<string, string>>();
function lookup(lang: Lang, text: string): string | null {
  const tab = TABLES[lang]; if (!tab) return null;
  const hit = tab[text]; if (hit) return hit;
  let m = lower.get(lang);
  if (!m) { m = new Map(Object.entries(tab).map(([k, v]) => [k.toLowerCase(), v])); lower.set(lang, m); }
  const v = m.get(text.toLowerCase());
  if (!v) return null;
  return text === text.toUpperCase() && /[A-Z]/.test(text) ? v.toLocaleUpperCase(lang) : v;
}
/** Phrase-table coverage: how many of the English phrases a language translates. */
export const coverage = (lang: Lang) => Object.keys(TABLES[lang] ?? {}).length;
export function translateText(lang: Lang, text: string): string {
  const t = text.trim(); if (!t) return text;
  const v = lookup(lang, t);
  return v ? text.replace(t, v) : text;
}
const ATTRS = ['title', 'aria-label', 'placeholder'] as const;
/** Translate a rendered tree in place (no-op in English). */
export function translateTree(root: ParentNode | null) {
  const lang = getLang();
  if (lang === 'en' || !root || !TABLES[lang] || typeof document === 'undefined') return;
  const w = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const v = n.nodeValue; if (!v || v.length > 320) continue;
    const t = translateText(lang, v); if (t !== v) n.nodeValue = t;
  }
  for (const el of (root as Element).querySelectorAll?.('[title],[aria-label],[placeholder]') ?? []) for (const a of ATTRS) {
    const v = el.getAttribute(a); if (!v) continue;
    const t = translateText(lang, v); if (t !== v) el.setAttribute(a, t);
  }
}
/**
 * Overlays drawn outside the main screen (mini-game lobbies, the Hadal War battlefield, toasts): translate whatever
 * is added or changed there, once a frame at most. Idempotent: an already-translated text no longer matches.
 */
let watching = false;
export function watchOverlays() {
  if (watching || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  watching = true;
  const app = document.getElementById('app');
  let queued = false;
  const pass = () => { queued = false; if (getLang() === 'en') return; for (const el of Array.from(document.body.children)) if (el !== app && el.tagName !== 'SCRIPT') translateTree(el); };
  new MutationObserver(() => { if (!queued && getLang() !== 'en') { queued = true; requestAnimationFrame(pass); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
