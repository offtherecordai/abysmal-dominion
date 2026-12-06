/** The banned vocabulary, ROT13-encoded so the test sources never spell the words out themselves. */
export const rot13 = (t: string) => t.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });
export const BANNED = [
  'sheanpr', 'boryvfx', 'ongulfcurer', 'ongulubhfr', 'ongulny', 'nyyvnapr', 'pyna', 'thvyq', 'puvrs', 'funeq', 'fcrrqhc', 'fcrrq-hc', 'trzf', 'qvnzbaq', 'neran', 'ynolevagu', 'penml wbr', 'qnloernx', 'rkcybengvba', 'rkcrqvgvba', 'unyy bs puvrsf', 'sentzragf', 'fbhyf', 'qbffvre',
  'urnqdhnegref', 'onaare', 'orne genc', 'ornegenc', 'sbhaqel', 'gvyrf', 'tngurevat', 'ureb funeq',
].map(rot13);
/** Banned as whole words only (they sit inside ordinary words such as "archive"). */
export const BANNED_WORDS = ['uvir', 'ud'].map((w) => new RegExp(`\\b${rot13(w)}\\b`, 'i'));
