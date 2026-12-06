/**
 * Owner / Enforcer grants: what the game's owner can give their own account for testing and for policing the
 * trench. Every grant refuses unless `state.isDeveloperOwner` is set. On the game server that flag is written
 * only by the server (from its OWNER_USER_IDS list), so these are safe to keep in the shared command table.
 * The unlock itself, and the screen, are utils/devEnforcer.ts and ui/profile.ts.
 */
import { BUILDINGS } from '../data/buildings';
import { domeTierFor } from '../data/dome';
import { RESOURCE_IDS } from '../data/resources';
import { OVERDRIVE_PCT } from './actions';
import { chargeCap } from './economy';
import { unlockAllCosmetics } from './profile';
import { log, type GameState } from './state';
import { VEIL_TIERS, grantVeil } from './veil';
import { removeDome, spawnDome } from './warden';

export const ENFORCER_ACTIONS = ['cosmetics', 'resources', 'veils', 'core', 'overdrive', 'bully', 'small', 'clear'] as const;
export type EnforcerAction = (typeof ENFORCER_ACTIONS)[number];

/** Testing caps: high, and still short on the HUD ("5M", "500K"). */
export const ENFORCER_RESOURCE_CAP = 5_000_000;
export const ENFORCER_CRYSTAL_CAP = 500_000;
export const ENFORCER_VEILS = 10;

export type EnforcerResult = { ok: true; name: string } | { ok: false; reason: string };
export const isOwner = (s: GameState) => s.isDeveloperOwner === true;

export function enforcerGrant(s: GameState, action: EnforcerAction): EnforcerResult {
  if (!isOwner(s)) return { ok: false, reason: 'Owner tools are locked' };
  const done = (name: string): EnforcerResult => { log(s, `[Enforcer] ${name}`); return { ok: true, name }; };
  switch (action) {
    case 'cosmetics': { const n = unlockAllCosmetics(s); return done(n ? `Unlocked ${n} badge frames and dome skins` : 'Every badge frame and dome skin is already unlocked'); }
    case 'resources':
      for (const r of RESOURCE_IDS) s.resources[r] = Math.max(s.resources[r], ENFORCER_RESOURCE_CAP);
      s.crystals = Math.max(s.crystals, ENFORCER_CRYSTAL_CAP);
      return done('Resources and Crystals topped up to the testing caps');
    case 'veils':
      for (const t of VEIL_TIERS) grantVeil(s, t, ENFORCER_VEILS);
      return done(`+${ENFORCER_VEILS} of every Ghost Veil tier`);
    case 'core': {
      const core = s.plots.p_magmacore;
      core.level = BUILDINGS.magmacore.maxLevel;
      // The tier-up showcase is for players earning it: skip straight to the final tier.
      s.seenTier = Math.max(s.seenTier, domeTierFor(core.level).tier);
      s.thermal.integrity = 100;
      s.breach.startedAt = 0; s.breach.until = 0; s.breach.attacker = '';
      s.charge = Math.max(s.charge, chargeCap(s));
      return done(`Magma Core Lv ${core.level}, hull 100%, Searchlight ${Math.floor(s.charge)}/${chargeCap(s)}`);
    }
    case 'overdrive': {
      const on = !(s.enforcer?.overdrive);
      s.enforcer = { overdrive: on };
      return done(on ? `Enforcer Overdrive ON: fleets and heroes fight at +${OVERDRIVE_PCT}%` : 'Enforcer Overdrive OFF');
    }
    case 'bully': { const d = spawnDome(s, 'bully', true); return d ? done(`Test bully ${d.name} anchored at (${d.X}, ${d.Y})`) : { ok: false, reason: 'No open water near your dome' }; }
    case 'small': { const d = spawnDome(s, 'small', true); return d ? done(`Test small dome ${d.name} placed at (${d.X}, ${d.Y})`) : { ok: false, reason: 'No open water near your dome' }; }
    case 'clear': { const ids = (s.warden?.domes ?? []).filter((d) => d.test).map((d) => d.id); for (const id of ids) removeDome(s, id); return done(`Removed ${ids.length} test dome${ids.length === 1 ? '' : 's'}`); }
  }
}
