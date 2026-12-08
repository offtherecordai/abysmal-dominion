/**
 * Retired names in older saves. Earlier versions of the game stored a few ids (state keys, building, plot, skin,
 * grant and report kinds) and wrote log lines under names that are now off-limits. When a save still carries
 * any of them, its text is rewritten to the current names before it is parsed, so progress carries over and no
 * old word ever reaches the screen again.
 *
 * The retired words are kept ROT13-encoded so this file, like the rest of the codebase, never spells them out.
 */
export const rot13 = (t: string) => t.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const I = '[A-Za-z0-9_$]';

type Rule = [RegExp, string];
// [old word (encoded), lowerCamel prefix, lower id, Camel, UPPER, prose]
const WORDS: [string, string, string, string, string, string][] = [
  ['boryvfxf', 'magmaCores', 'magmacores', 'MagmaCores', 'MAGMA_CORES', 'Magma Cores'],
  ['boryvfx', 'magmaCore', 'magmacore', 'MagmaCore', 'MAGMA_CORE', 'Magma Core'],
  ['nyyvnaprf', 'pacts', 'pacts', 'Pacts', 'PACTS', 'Covenants'],
  ['nyyvnapr', 'pact', 'pact', 'Pact', 'PACT', 'Covenant'],
  ['trzf', 'crystals', 'crystals', 'Crystals', 'CRYSTALS', 'Crystals'],
  ['trz', 'crystal', 'crystal', 'Crystal', 'CRYSTAL', 'Crystal'],
  ['funeqf', 'signatures', 'signatures', 'Signatures', 'SIGNATURES', 'Bio-Signatures'],
  ['funeq', 'signature', 'signature', 'Signature', 'SIGNATURE', 'Bio-Signature'],
  ['fcrrqhcf', 'accelerators', 'accelerators', 'Accelerators', 'ACCELERATORS', 'Hydro-Accelerators'],
  ['fcrrqhc', 'accelerator', 'accelerator', 'Accelerator', 'ACCELERATOR', 'Hydro-Accelerator'],
  ['neranf', 'crucibles', 'crucibles', 'Crucibles', 'CRUCIBLES', 'Crucibles'],
  ['neran', 'crucible', 'crucible', 'Crucible', 'CRUCIBLE', 'Crucible'],
  ['rkcrqvgvba', 'sublevel', 'sublevel', 'Sublevel', 'SUBLEVEL', 'Sub-Level Push'],
  ['sbhaqel', 'smeltery', 'smeltery', 'Smeltery', 'SMELTERY', 'Smeltery'],
  ['gvyrf', 'cells', 'cells', 'Cells', 'CELLS', 'cells'],
  ['tngurevat', 'dredging', 'dredging', 'Dredging', 'DREDGING', 'Dredging'],
  ['ivc', 'prestige', 'prestige', 'Prestige', 'Prestige', 'Prestige'],
  ['onaaref', 'crests', 'crests', 'Crests', 'CRESTS', 'Crests'],
  ['onaare', 'crest', 'crest', 'Crest', 'CREST', 'Crest'],
];
// Whole phrases first (encoded old phrase -> new).
const PHRASES: [string, string][] = [
  ['Zlguvp ureb funeqf', 'Mythic Bio-Signatures'], ['Zlguvp funeqf', 'Mythic Bio-Signatures'], ['Havirefny Ureb Funeqf', 'Universal Bio-Signatures'],
  ['Ureb Funeqf', 'Bio-Signatures'], ['Ureb funeqf', 'Bio-Signatures'], ['ureb funeqf', 'Bio-Signatures'],
  ['Fcrrq-hcf', 'Hydro-Accelerators'], ['fcrrq-hcf', 'Hydro-Accelerators'], ['Fcrrq-hc', 'Hydro-Accelerator'], ['fcrrq-hc', 'Hydro-Accelerator'],
  ['Nolffny Neran', 'Abyssal Crucible'], ['Nolffny Rkcrqvgvba', 'Sub-Level Push'], ['Gerapu Rkcrqvgvba', 'Sub-Level Push'],
  ['Puvrs Ratvarre', 'Prime Engineer'], ['gvqrtrzf', 'tidecrystals'],
];
const RULES: Rule[] = [
  [new RegExp(rot13('ureb') + rot13('Funeqf'), 'g'), 'bioSignatures'],
  [new RegExp(rot13('Ureb') + rot13('Funeqf'), 'g'), 'BioSignatures'],
];
for (const [enc, camelLo, lo, Camel, UPPER, prose] of WORDS) {
  const w = rot13(enc), W = cap(w), U = w.toUpperCase();
  RULES.push(
    [new RegExp(`(?<![a-z])${w}(?=[A-Z])`, 'g'), camelLo],
    [new RegExp(`(?<=${I})${W}|${W}(?=${I})`, 'g'), Camel],
    [new RegExp(`(?<![A-Za-z])${U}(?![A-Za-z])`, 'g'), UPPER],
    [new RegExp(`(?<![a-z])${w}(?![a-z])`, 'g'), lo],
    [new RegExp(`(?<![A-Za-z])${W}(?![a-z])`, 'g'), prose],
  );
}
const ANY = new RegExp(WORDS.map(([e]) => rot13(e)).join('|'), 'i');

/** True when a save's text still carries a retired name. */
export const hasRetiredNames = (text: string) => ANY.test(text);
/** Rewrite every retired name in a save's text to the current one. */
export function modernizeSaveText(text: string): string {
  if (!hasRetiredNames(text)) return text;
  let t = text;
  for (const [a, b] of PHRASES) t = t.split(rot13(a)).join(b);
  for (const [rx, rep] of RULES) t = t.replace(rx, rep);
  return t;
}

/**
 * Packs whose id changed before any app store carried them. A store product id is permanent once created, so every
 * pack's id is now exactly the product id the stores sell it under. Saves and older game builds may still use the
 * old id; save.ts and storeids.ts read it through this map.
 */
export const RETIRED_SKU: ReadonlyMap<string, string> = new Map([
  ['speed_m', 'accelerator_cache'], ['speed_l', 'accelerator_vault'], ['speed_crystals_60', 'accelerator_60m'],
]);
