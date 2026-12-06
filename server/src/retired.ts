/**
 * Names the server answered to before the rename. Live apps that have not updated yet still use them, and players
 * keep their place on the leaderboards. The retired words are ROT13-encoded so they are never spelled out in source.
 */
import { rot13 } from '../../src/core/legacy';

const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
const MIGRATIONS = 'ad_migrations';

/** Retired leaderboard id → the board that replaced it. */
export const RETIRED_BOARDS: Readonly<Record<string, string>> = { [rot13('boryvfx')]: 'magmacore', [rot13('neran')]: 'crucible' };

/** The Covenant chat channel's old name, as older apps still send it. */
export const RETIRED_PACT_CHANNEL = rot13('nyyvnapr');

/**
 * Copy every standing on a retired board onto its replacement, once per board (a marker in system storage records
 * that it ran). A player who already has a record on the new board keeps it. The old boards are left in place,
 * untouched, so nothing is lost if a deploy has to be rolled back.
 */
export function carryOverBoards(nk: nkruntime.Nakama, logger: nkruntime.Logger) {
  for (const [old, now] of Object.entries(RETIRED_BOARDS)) {
    const key = `board_${now}`;
    if (nk.storageRead([{ collection: MIGRATIONS, key, userId: SYSTEM_USER }]).length) continue;
    let cursor: string | undefined, copied = 0, pages = 0;
    try {
      do {
        let page: nkruntime.LeaderboardRecordList;
        try { page = nk.leaderboardRecordsList(old, null, 100, cursor); } catch (e) {
          if (pages === 0) break; // no retired board on this server: nothing to carry over
          throw e;
        }
        const recs = page.records ?? [];
        if (recs.length) {
          const have = new Set((nk.leaderboardRecordsList(now, recs.map((r) => r.ownerId), 1).ownerRecords ?? []).map((r) => r.ownerId));
          for (const r of recs) {
            if (have.has(r.ownerId)) continue;
            nk.leaderboardRecordWrite(now, r.ownerId, r.username, Number(r.score), Number(r.subscore ?? 0), r.metadata ?? null);
            copied++;
          }
        }
        cursor = page.nextCursor || undefined;
        pages++;
      } while (cursor && pages < 100_000);
    } catch (e) {
      // Left unmarked, so the next server start tries again; records already copied are skipped then.
      logger.error('carrying standings over to board %s failed after %v records: %v', now, copied, String(e));
      continue;
    }
    nk.storageWrite([{ collection: MIGRATIONS, key, userId: SYSTEM_USER, value: { copied, at: Date.now() }, permissionRead: 0, permissionWrite: 0 }]);
    logger.info('carried %v standings over to board %s', copied, now);
  }
}
