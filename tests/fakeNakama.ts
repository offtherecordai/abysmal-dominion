/** In-memory stand-in for the slice of the Nakama runtime the server module uses. */
export class FakeNakama implements nkruntime.Nakama {
  storage = new Map<string, { value: Record<string, unknown>; version: string }>();
  boards = new Map<string, Map<string, { username?: string; score: number }>>();
  validated: nkruntime.ValidatedPurchase[] = [];
  private seen = new Set<string>();
  private v = 0;
  writes = 0;

  storageRead(reqs: nkruntime.StorageReadRequest[]): nkruntime.StorageObject[] {
    return reqs.flatMap((r) => {
      const o = this.storage.get(`${r.userId}/${r.collection}/${r.key}`);
      return o ? [{ ...r, value: JSON.parse(JSON.stringify(o.value)), version: o.version }] : [];
    });
  }
  storageWrite(reqs: nkruntime.StorageWriteRequest[]) {
    return reqs.map((r) => {
      const k = `${r.userId}/${r.collection}/${r.key}`;
      const cur = this.storage.get(k);
      if (r.version === '*' ? !!cur : r.version !== undefined && cur?.version !== r.version) throw new Error('Storage write rejected - version check failed.');
      const version = String(++this.v);
      this.storage.set(k, { value: JSON.parse(JSON.stringify(r.value)), version });
      this.writes++;
      return { version };
    });
  }
  leaderboardCreate(id: string) { if (!this.boards.has(id)) this.boards.set(id, new Map()); }
  leaderboardRecordWrite(id: string, ownerId: string, username?: string, score = 0) {
    const b = this.boards.get(id); if (!b) throw new Error('no board');
    const prev = b.get(ownerId);
    if (!prev || score > prev.score) b.set(ownerId, { username, score });
    return { ownerId, username, score, rank: 0 };
  }
  leaderboardRecordsList(id: string, ownerIds?: string[] | null, limit = 50): nkruntime.LeaderboardRecordList {
    const rows = [...(this.boards.get(id) ?? new Map()).entries()].sort((a, b) => b[1].score - a[1].score)
      .map(([ownerId, r], i) => ({ ownerId, username: r.username, score: r.score, rank: i + 1 }));
    return { records: rows.slice(0, limit), ownerRecords: rows.filter((r) => ownerIds?.includes(r.ownerId)) };
  }
  private validate(): nkruntime.ValidatePurchaseResponse {
    return { validatedPurchases: this.validated.map((p) => { const seenBefore = this.seen.has(p.transactionId); this.seen.add(p.transactionId); return { ...p, seenBefore }; }) };
  }
  purchaseValidateApple() { return this.validate(); }
  purchaseValidateGoogle() { return this.validate(); }
}

export const ctxFor = (userId: string, env: Record<string, string> = {}): nkruntime.Context => ({ userId, username: `user_${userId.slice(0, 4)}`, env });
