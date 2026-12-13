/**
 * The battle debrief: why a battle went the way it did, in plain words, and what to change — read from the report
 * itself (power, composition, heroes, skills, faction edge, how the losses fell), so it explains every battle the
 * same way and never guesses.
 */
import type { BattleReport } from './combat';
import { TROOP_CLASSES, TROOPS, squadSize, type TroopClass } from '../data/troops';
import { HERO_BY_ID } from '../data/heroes';
import { FACTION_BY_ID } from '../data/factions';
import { setBonus } from './factions';

export interface Debrief { verdict: string; reasons: { good: boolean; text: string }[]; tips: string[]; stats: { label: string; value: string }[] }
const pct = (n: number) => `${Math.round(n * 100)}%`;
export function debrief(b: BattleReport, opts: { fortified?: boolean } = {}): Debrief {
  const won = b.winner === 'attacker', reasons: Debrief['reasons'] = [], tips: string[] = [];
  const aStart = squadSize(b.attackerStart), dStart = squadSize(b.defenderStart), aEnd = squadSize(b.attackerEnd), dEnd = squadSize(b.defenderEnd);
  const ratio = b.defenderPower > 0 ? b.attackerPower / b.defenderPower : 9;
  // Power.
  if (ratio >= 1.25) reasons.push({ good: true, text: `Your fleet was ${ratio.toFixed(1)}× the enemy's power.` });
  else if (ratio <= 0.8) reasons.push({ good: false, text: `The enemy had ${(1 / Math.max(0.01, ratio)).toFixed(1)}× your power.` });
  else reasons.push({ good: won, text: 'The fleets were evenly matched: details decided it.' });
  // Heroes, their set and their skills.
  const heroes = (b.heroes ?? []).filter((id) => HERO_BY_ID[id]);
  if (!heroes.length) { reasons.push({ good: false, text: 'No hero led the fleet.' }); tips.push('Send heroes with every fleet: each adds a fleet-wide aura and fires active skills.'); }
  else {
    const set = setBonus(heroes);
    reasons.push({ good: true, text: `${HERO_BY_ID[heroes[0]].name.split('"')[0].trim()} led${heroes.length > 1 ? ` with ${heroes.length - 1} more` : ''}${set.faction ? `, a ${FACTION_BY_ID[set.faction].name.replace('The ', '')} ${set.size >= 3 ? 'full set' : 'set'}` : ''}.` });
    if (!set.faction && heroes.length >= 2) tips.push('Pair heroes of one faction for its set bonus (two or three in a fleet).');
  }
  const skillPct = (b.bursts ?? []).reduce((a, x) => a + x.pct, 0);
  if (b.bursts?.length) reasons.push({ good: true, text: `${b.bursts.length} hero skill${b.bursts.length === 1 ? '' : 's'} fired (+${Math.round(skillPct)}% on burst rounds).` });
  // Composition against the enemy's front.
  const enemyFront = TROOP_CLASSES.filter((c) => (b.defenderStart[c] ?? 0) > 0).sort((x, y) => (b.defenderStart[y] ?? 0) - (b.defenderStart[x] ?? 0))[0] as TroopClass | undefined;
  const mine = (c: TroopClass) => (b.attackerStart[c] ?? 0) / Math.max(1, aStart);
  if (enemyFront === 'rifleman' && mine('sapper') < 0.2) tips.push(`Their line was mostly ${TROOPS.rifleman.name}: ${TROOPS.sapper.name} strike those first.`);
  if (enemyFront === 'ironclad' && mine('rifleman') + mine('ironclad') < 0.5) tips.push(`Their line was mostly ${TROOPS.ironclad.name}: ${TROOPS.rifleman.name} and ${TROOPS.ironclad.name} grind them down.`);
  if (opts.fortified && (b.attackerStart.rally ?? 0) === 0) tips.push(`Fortified targets take bonus damage from ${TROOPS.rally.name}s (siege): bring a few.`);
  // How the losses fell.
  const worst = b.rounds.reduce((w, r) => { const n = squadSize(r.attackerLosses); return n > w.n ? { n, round: r.round } : w; }, { n: 0, round: 0 });
  if (worst.n > 0 && aStart > 0 && worst.n / aStart > 0.25) reasons.push({ good: false, text: `Round ${worst.round} cost ${pct(worst.n / aStart)} of your fleet in one exchange.` });
  if (!won && ratio < 1) tips.push('Raise troop tier and attack research at the Naval Academy, or bring a larger fleet.');
  if (won && aEnd / Math.max(1, aStart) < 0.5) tips.push('A costly win: a bigger margin of power keeps more subs afloat.');
  const stats = [
    { label: 'Your fleet afloat', value: `${aEnd.toLocaleString('en-US')} / ${aStart.toLocaleString('en-US')}` },
    { label: 'Enemy afloat', value: `${dEnd.toLocaleString('en-US')} / ${dStart.toLocaleString('en-US')}` },
    { label: 'Enemy destroyed', value: pct((dStart - dEnd) / Math.max(1, dStart)) },
    { label: 'Rounds', value: String(b.rounds.length) },
  ];
  const verdict = won ? (ratio >= 1.25 ? 'A clear win: you out-powered them.' : 'A narrow win.') : ratio <= 0.8 ? 'Outgunned: the enemy fleet was stronger.' : 'A close loss: composition and heroes decided it.';
  return { verdict, reasons, tips: tips.slice(0, 3), stats };
}
