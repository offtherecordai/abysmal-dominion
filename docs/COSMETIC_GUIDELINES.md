# Cosmetic design guidelines

These rules bind every future developer and every AI coding assistant working on Abysmal Dominion.

## The Creator's Citadel — permanent one-of-one rule

**The Creator's Citadel** (`creators_citadel`, rarity *Creator Exclusive*, *1 of 1*) is the personal Dome skin of the
game's creator. It is permanently exclusive for the whole lifespan of the game. Nothing in this section may be relaxed,
worked around or "temporarily" suspended.

### Ownership
- Exactly one account owns it: the account whose immutable account id is set as `CREATOR_USER_ID` in the game
  server's `.env` (or hard-coded in `CREATOR_ACCOUNT_ID`, `server/src/game.ts`). Ownership follows that id, never a
  display name.
- Ownership is not an item in any save. The server stamps `isCreator` from the account id on every request
  (`stampCreator`) and strips the skin from everyone else (`sanitizeCreatorSkin`). Nothing can be lost in a migration,
  reinstall or device change, because nothing is stored.
- Owner, administrator, moderator, enforcer, developer or employee roles **never** grant it. `OWNER_USER_IDS` is a
  separate setting and must stay separate.
- It cannot be traded, gifted, transferred or lent.

### It must never be
- sold, auctioned, priced, or offered in any shop, bundle, special purchase or subscription;
- placed in reward chests, events, battle passes, promotional codes, milestones or loot tables;
- given to any other account, including other administrators, moderators, employees or developers;
- recoloured, renamed, re-skinned or re-released in any variant;
- imitated: its silhouette (royal castle with sapphire spires, gilded trim and a crowned glass dome), its combination of
  crown, trident insignia, architecture and signature effects (turning golden halo over the crown, crown energy rings,
  gold-and-cyan foundation aura) must not be reused for another cosmetic;
- reduced in status or made obtainable in any way.

Future premium, legendary, mythic and royal Dome skins may be spectacular, but each must have its own independent
design and identity.

### Nameplate and inspection
- While equipped, the dome carries the nameplate **♛ THE CREATOR ♛**. No other cosmetic may use it.
- Other players who select the dome see *THE CREATOR'S CITADEL · Creator Exclusive · 1 of 1 · Availability:
  Permanently Unobtainable*.

### Gameplay
It is cosmetic only: no combat power, production, damage, defence, construction or research speed, fleet capacity or
any other advantage.

### Code that enforces this (do not weaken)
- `src/core/creator.ts`: the rules (`isCreator`, `ownsSkin`, `visibleSkins`, `obtainableSkins`, `sanitizeCreatorSkin`).
- `src/core/actions.ts` `equipSkin`, `src/core/grants.ts` (skin grants), `src/core/profile.ts` (`unlockAllCosmetics`,
  `equippedSkin`).
- `server/src/game.ts` `stampCreator`; `server/src/sectors.ts` `registerDome` (only the stamped creator is published
  with the Citadel).
- `tests/creator.test.ts`: regression tests. They must keep passing; never delete or loosen them.

### Art
- Master: `assets/art/creators_citadel_source.png` (the creator's reference) and
  `assets/art/creators_citadel_cutout_master.png` (background removed). Keep both.
- Runtime: `public/sprites/skins/creators_citadel.webp` (720 px), `@2x.webp` (1440 px), `_thumb.webp` (240 px).
- Effects: `src/ui/skinfx.ts` (`creators_citadel` painter), drawn only on screen, paused in Battery Saver and for
  reduced motion.

## Other cosmetics
- Every skin that can be obtained must appear in `obtainableSkins()`; exclusives and the Creator's Citadel never do.
- New cosmetics state their source honestly (shop, pass, event, crystals) and never imply exclusivity they lack.
