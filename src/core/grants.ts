import { isCreatorSkin } from './creator';
import { ops } from './ops/state';
import { loops } from './loopstate';
import { grantVeil, tierForHours } from './veil';
import { HERO_BY_ID, UNLOCK_TAGS } from '../data/heroes';
import { TROOP_CLASSES } from '../data/troops';
import type { Grant } from '../monetization/catalog';
import { grantResources } from './economy';
import { blankHero, drawTags, heroTagName } from './heroes';
import { CARD_UPFRONT, MARCH_PACK_MAX, PERMANENT, log, type GameState } from './state';
import { addFuelCells } from './storm';
import { exp, openGearChest } from './expstate';

/** Single entry point for giving players anything. */
export function applyGrant(state: GameState, g: Grant) {
  switch (g.type) {
    case 'crystals': state.crystals += g.amount; break;
    case 'batteryPacks': state.batteryPacks += g.amount; break;
    case 'batteryCells': state.batteryCells += g.amount; break;
    case 'resources': grantResources(state, g.bag); break;
    case 'acceleratorMinutes': state.acceleratorMinutes += g.amount; break;
    case 'silverKeys': state.silverKeys += g.amount; break;
    case 'goldKeys': state.goldKeys += g.amount; break;
    case 'bioSignatures':
      // 'universal' (older rewards and mail) means Standard Blank BioTags now.
      if (g.heroId === 'universal') state.blankTags.rare += g.amount;
      else if (HERO_BY_ID[g.heroId]) (state.heroes[g.heroId] ??= blankHero(g.heroId)).signatures += g.amount;
      break;
    case 'blankTags': state.blankTags[g.rarity] += Math.max(0, Math.floor(g.amount)); break;
    case 'tagDraw': { const id = drawTags(state, g.rarity, g.amount); log(state, `+${g.amount} ${heroTagName(id)}${g.amount === 1 ? '' : 's'}`); break; }
    case 'heroUnlock': {
      const h = state.heroes[g.heroId];
      if (h && h.stars > 0) h.signatures += UNLOCK_TAGS[HERO_BY_ID[g.heroId].rarity];
      else state.heroes[g.heroId] = { ...blankHero(g.heroId), stars: 1, step: 0, signatures: h?.signatures ?? 0, gear: h?.gear ?? {} };
      log(state, `${HERO_BY_ID[g.heroId].name} joins your command!`);
      // A saved squad with a free place takes the newcomer at once (an unsaved one picks the best squad by itself).
      { const slots = exp(state).heroes;
        if (slots.some(Boolean) && !slots.includes(g.heroId)) {
          const front = ['ironclad', 'rally'].includes(HERO_BY_ID[g.heroId].specialty);
          const order = front ? [0, 1, 2, 3, 4] : [2, 3, 4, 0, 1];
          const at = order.find((i) => !slots[i]);
          if (at != null) slots[at] = g.heroId;
        } }
      break;
    }
    case 'gear': {
      const h = (state.heroes[g.heroId] ??= blankHero(g.heroId));
      const cur = h.gear[g.slot];
      if (!cur || cur.level < g.level) h.gear[g.slot] = { level: g.level, stars: Math.max(cur?.stars ?? 0, g.stars ?? 0) };
      else state.relicEssence += Math.round(g.level / 2); // duplicate: refunded as Pulse Filaments
      break;
    }
    // Stamina rewards now fill the Searchlight (items may push Charge past the cap).
    case 'stamina': state.charge += g.amount; break;
    case 'skillManuals': state.skillManuals += g.amount; break;
    case 'combatManuals': state.combatManuals += g.amount; break;
    case 'relicEssence': state.relicEssence += g.amount; break;
    case 'fuelCells': addFuelCells(state, g.amount); break;
    case 'troops': for (const c of TROOP_CLASSES) state.troops[c] = (state.troops[c] ?? 0) + (g.squad[c] ?? 0); break;
    case 'prestigePoints': state.prestigePoints += g.amount; break;
    case 'marchQueue': state.marchPacks = Math.min(MARCH_PACK_MAX, (state.marchPacks ?? 0) + g.amount); break;
    case 'builderDrone':
      if (g.days === 'permanent') state.builderDroneUntil = PERMANENT;
      else if (state.builderDroneUntil !== PERMANENT) state.builderDroneUntil = Math.max(state.builderDroneUntil, state.now) + g.days * 86_400_000;
      break;
    case 'monthlyCard': {
      const c = state.monthlyCards[g.tier];
      // A fresh card starts its running total again; a renewal while active keeps counting.
      c.collected = (c.until > state.now ? c.collected ?? CARD_UPFRONT[g.tier] : 0) + CARD_UPFRONT[g.tier];
      c.until = Math.max(c.until, state.now) + g.days * 86_400_000;
      break;
    }
    case 'seasonPass': state.seasonPass.premium = true; break;
    case 'expManuals': exp(state).manuals += Math.max(0, Math.floor(g.amount)); break;
    case 'blueprints': exp(state).blueprints += Math.max(0, Math.floor(g.amount)); break;
    case 'gearChest': openGearChest(state, g.level); break;
    case 'depthPass': exp(state).pass = true; break;
    case 'veil': grantVeil(state, g.tier, g.amount); break;
    case 'teleport': state.teleports ??= { random: 0, exact: 0 }; state.teleports[g.kind] = Math.min(9999, (state.teleports[g.kind] ?? 0) + Math.max(0, Math.floor(g.amount))); break;
    // Legacy grant (saved offers, old live-ops mail): hours of protection become the matching Ghost Veil item.
    case 'shield': grantVeil(state, tierForHours(g.hours), 1); break;
    case 'pearls': { const o = ops(state); o.dive.pearls += Math.max(0, Math.floor(g.amount)); break; }
    case 'frame': { const b = (state.badges ??= { owned: ['steel', 'cobalt'], equipped: 'steel' }); if (!b.owned.includes(g.id)) b.owned.push(g.id); break; }
    case 'material': { const n = Math.max(0, Math.floor(g.amount)); state.materials ??= {}; state.materials[g.id] = (state.materials[g.id] ?? 0) + n; break; }
    // The Creator's Citadel is never granted (core/creator.ts): a grant naming it does nothing.
    case 'skin': if (!isCreatorSkin(g.skinId) && !state.skins.owned.includes(g.skinId)) state.skins.owned.push(g.skinId); break;
    case 'autoPass': { const a = loops(state).auto; a.until = Math.max(a.until, state.now) + Math.max(0, g.days) * 86_400_000; break; }
    case 'chips': loops(state).roulette.chips += Math.max(0, Math.floor(g.amount)); break;
  }
}

export const applyGrants = (state: GameState, gs: Grant[]) => { for (const g of gs) applyGrant(state, g); };

/** Types that are a plain count: two of them add up to one. */
const COUNTED = new Set(['crystals', 'batteryPacks', 'batteryCells', 'acceleratorMinutes', 'silverKeys', 'goldKeys', 'stamina', 'skillManuals', 'combatManuals', 'fuelCells', 'relicEssence', 'prestigePoints', 'expManuals', 'blueprints', 'pearls']);
/** Fold a list of grants (several claims at once) into one entry per item, for a single reward pop-up. */
export function mergeGrants(list: Grant[]): Grant[] {
  const out: Grant[] = [], at = new Map<string, number>();
  for (const g of list) {
    const key = g.type === 'resources' ? 'resources' : COUNTED.has(g.type) ? g.type
      : g.type === 'bioSignatures' ? `sig:${g.heroId}` : g.type === 'blankTags' || g.type === 'tagDraw' ? `${g.type}:${g.rarity}` : g.type === 'material' ? `mat:${g.id}` : '';
    const i = key ? at.get(key) : undefined;
    if (i == null) { if (key) at.set(key, out.length); out.push(structuredClone(g)); continue; }
    const have = out[i];
    if (have.type === 'resources' && g.type === 'resources') { for (const [r, n] of Object.entries(g.bag)) (have.bag as Record<string, number>)[r] = ((have.bag as Record<string, number>)[r] ?? 0) + (n ?? 0); }
    else if ('amount' in have && 'amount' in g) have.amount += g.amount;
  }
  return out;
}
