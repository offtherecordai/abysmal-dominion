/** The banned vocabulary, ROT13-encoded so the test sources never spell the words out themselves. */
export const rot13 = (t: string) => t.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });
export const BANNED = [
  'sheanpr', 'boryvfx', 'ongulfcurer', 'ongulubhfr', 'ongulny', 'nyyvnapr', 'pyna', 'thvyq', 'puvrs', 'funeq', 'fcrrqhc', 'fcrrq-hc', 'trzf', 'qvnzbaq', 'neran', 'ynolevagu', 'penml wbr', 'qnloernx', 'rkcybengvba', 'rkcrqvgvba', 'unyy bs puvrsf', 'sentzragf', 'fbhyf', 'qbffvre',
].map(rot13);
