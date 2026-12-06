/**
 * Patch notes: public/patch-notes.json ships with the game (so it can show them too). The bot posts each entry once,
 * to the announcements channel, the first time it sees it after an update. On its very first run it posts only the
 * newest entry and records the rest, so joining the server never floods the channel with history.
 */
export interface PatchNote { id: string; date: string; title: string; notes: string[] }

export function parseNotes(json: string): PatchNote[] {
  const data = JSON.parse(json) as { releases?: unknown };
  if (!Array.isArray(data.releases)) return [];
  return data.releases.filter((r): r is PatchNote => !!r && typeof r === 'object' && typeof (r as PatchNote).id === 'string' && typeof (r as PatchNote).title === 'string' && Array.isArray((r as PatchNote).notes));
}

/** Entries to post now, oldest first, and the full set of ids to remember. */
export function unposted(notes: PatchNote[], posted: string[] | undefined): { post: PatchNote[]; remember: string[] } {
  const all = notes.map((n) => n.id);
  if (!posted) return { post: notes.slice(0, 1), remember: all };
  const seen = new Set(posted);
  return { post: notes.filter((n) => !seen.has(n.id)).reverse(), remember: [...new Set([...posted, ...all])] };
}
