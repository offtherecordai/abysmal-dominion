/** In-memory stand-in for the slice of the Nakama runtime the server module uses. */
export class FakeNakama implements nkruntime.Nakama {
  storage = new Map<string, { value: Record<string, unknown>; version: string }>();
  boards = new Map<string, Map<string, { username?: string; score: number; metadata?: Record<string, unknown> }>>();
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
  leaderboardRecordWrite(id: string, ownerId: string, username?: string, score = 0, _subscore = 0, metadata: Record<string, unknown> | null = null) {
    const b = this.boards.get(id); if (!b) throw new Error('no board');
    const prev = b.get(ownerId);
    if (!prev || score > prev.score) b.set(ownerId, { username, score, metadata: metadata ?? undefined });
    return { ownerId, username, score, rank: 0 };
  }
  leaderboardRecordsList(id: string, ownerIds?: string[] | null, limit = 50): nkruntime.LeaderboardRecordList {
    const rows = [...(this.boards.get(id) ?? new Map()).entries()].sort((a, b) => b[1].score - a[1].score)
      .map(([ownerId, r], i) => ({ ownerId, username: r.username, score: r.score, rank: i + 1, metadata: r.metadata }));
    return { records: rows.slice(0, limit), ownerRecords: rows.filter((r) => ownerIds?.includes(r.ownerId)) };
  }
  private validate(): nkruntime.ValidatePurchaseResponse {
    return { validatedPurchases: this.validated.map((p) => { const seenBefore = this.seen.has(p.transactionId); this.seen.add(p.transactionId); return { ...p, seenBefore }; }) };
  }
  leaderboardRecordsHaystack(id: string, ownerId: string, limit: number): nkruntime.LeaderboardRecordList {
    const all = this.leaderboardRecordsList(id, null, 10_000).records ?? [];
    const i = all.findIndex((r) => r.ownerId === ownerId);
    if (i < 0) throw new Error('owner has no record');
    return { records: all.slice(Math.max(0, i - Math.floor(limit / 2)), i + Math.ceil(limit / 2)) };
  }

  // ---- groups
  groups = new Map<string, nkruntime.Group & { members: Map<string, number> }>();
  private gid = 0;
  groupCreate(userId: string, name: string, _c?: string | null, _l?: string | null, description?: string | null, _a?: string | null, open?: boolean | null, metadata?: Record<string, unknown> | null, limit?: number | null): nkruntime.Group {
    if ([...this.groups.values()].some((g) => g.name === name)) throw new Error('Group name is in use.');
    const id = `00000000-0000-4000-8000-${String(++this.gid).padStart(12, '0')}`;
    const g = { id, creatorId: userId, name, description: description ?? '', open: !!open, edgeCount: 1, maxCount: limit ?? 100, metadata: metadata ?? {}, members: new Map([[userId, 0]]) };
    this.groups.set(id, g);
    return this.view(g);
  }
  private view(g: nkruntime.Group & { members: Map<string, number> }): nkruntime.Group { const { members, ...rest } = g; return { ...rest, edgeCount: members.size }; }
  groupDelete(id: string) { this.groups.delete(id); }
  groupsList(name?: string, _l?: string, open?: boolean, _m?: number, limit = 100) {
    return { groups: [...this.groups.values()].filter((g) => (name === undefined || g.name === name) && (open === undefined || g.open === open)).slice(0, limit).map((g) => this.view(g)) };
  }
  groupsGetId(ids: string[]) { return ids.flatMap((id) => (this.groups.has(id) ? [this.view(this.groups.get(id)!)] : [])); }
  groupUserJoin(id: string, userId: string) { const g = this.groups.get(id)!; if (g.members.size >= g.maxCount) throw new Error('full'); g.members.set(userId, 2); }
  groupUserLeave(id: string, userId: string) {
    const g = this.groups.get(id)!;
    if (g.members.get(userId) === 0 && ![...g.members].some(([u, st]) => u !== userId && st === 0) && g.members.size > 1) throw new Error('Cannot leave group when you are the last superadmin.');
    g.members.delete(userId);
  }
  groupUsersList(id: string) { const g = this.groups.get(id); return { groupUsers: g ? [...g.members].map(([userId, state]) => ({ user: { userId, username: `u_${userId.slice(0, 4)}` }, state })) : [] }; }
  groupUsersPromote(id: string, userIds: string[]) { const g = this.groups.get(id)!; for (const u of userIds) g.members.set(u, Math.max(0, (g.members.get(u) ?? 2) - 1)); }
  groupUsersKick(id: string, userIds: string[]) { const g = this.groups.get(id)!; for (const u of userIds) if (g.members.get(u) !== 0) g.members.delete(u); }
  groupUpdate(id: string, _u: string | null, name?: string | null, _c?: string | null, _l?: string | null, description?: string | null, _a?: string | null, open?: boolean | null, metadata?: Record<string, unknown> | null) {
    const g = this.groups.get(id)!;
    if (name) { if ([...this.groups.values()].some((x) => x.name === name && x.id !== id)) throw new Error('Group name is in use.'); g.name = name; }
    if (description != null) g.description = description; if (open != null) g.open = open; if (metadata) g.metadata = metadata;
  }
  userGroupsList(userId: string) { return { userGroups: [...this.groups.values()].filter((g) => g.members.has(userId)).map((g) => ({ group: this.view(g), state: g.members.get(userId)! })) }; }

  // ---- channels
  channels = new Map<string, nkruntime.ChannelMessage[]>();
  private mid = 0;
  channelIdBuild(sender: string, target: string, type: number) { if (!sender) throw new Error('expects sender id to be valid identifier'); return `${type}.${target}`; }
  channelMessageSend(channelId: string, content: Record<string, unknown> = {}, senderId?: string, username?: string) {
    const list = this.channels.get(channelId) ?? [];
    const messageId = `m${++this.mid}`;
    list.push({ channelId, messageId, senderId, username, content: JSON.stringify(content), createTime: Math.floor(Date.now() / 1000) + this.mid });
    this.channels.set(channelId, list);
    return { channelId, messageId };
  }
  channelMessagesList(channelId: string, limit = 50, forward = true) {
    const list = [...(this.channels.get(channelId) ?? [])];
    return { messages: (forward ? list : list.reverse()).slice(0, limit) };
  }

  /** Every notification the module sent, in order. */
  notifications: nkruntime.NotificationRequest[] = [];
  notificationsSend(list: nkruntime.NotificationRequest[]) { this.notifications.push(...JSON.parse(JSON.stringify(list))); }

  purchaseValidateApple() { return this.validate(); }
  purchaseValidateGoogle() { return this.validate(); }

  // ---- accounts
  deleted: string[] = [];
  leaderboardRecordDelete(id: string, ownerId: string) { this.boards.get(id)?.delete(ownerId); }
  /** Like Nakama: the account's own storage objects and group memberships go with it. */
  accountDeleteId(userId: string) {
    for (const k of [...this.storage.keys()]) if (k.startsWith(`${userId}/`)) this.storage.delete(k);
    for (const g of this.groups.values()) g.members.delete(userId);
    this.deleted.push(userId);
  }
  // ---- Authoritative matches: handlers registered by the test, run on demand (tickMatches) ----
  matchHandlers = new Map<string, nkruntime.MatchHandler<any>>();
  matches = new Map<string, { module: string; state: any; tick: number; tickRate: number }>();
  private matchSeq = 0;
  matchCreate(module: string, params: Record<string, unknown> = {}) {
    const h = this.matchHandlers.get(module); if (!h) throw new Error(`no match module ${module}`);
    const ctx = { userId: '', username: '', env: {} } as nkruntime.Context, log = { info() {}, warn() {}, error() {}, debug() {} };
    const r = h.matchInit(ctx, log, this, params);
    const id = `m${++this.matchSeq}.nakama`;
    this.matches.set(id, { module, state: r.state, tick: 0, tickRate: r.tickRate });
    return id;
  }
  private disp: nkruntime.MatchDispatcher = { broadcastMessage() {}, matchLabelUpdate() {} };
  matchSignal(id: string, data: string) {
    const m = this.matches.get(id); if (!m) throw new Error('match not found');
    const h = this.matchHandlers.get(m.module)!, ctx = { userId: '', username: '', env: {} } as nkruntime.Context, log = { info() {}, warn() {}, error() {}, debug() {} };
    const r = h.matchSignal(ctx, log, this, this.disp, m.tick, m.state, data);
    if (!r) { this.matches.delete(id); return ''; }
    m.state = r.state; return r.data ?? '';
  }
  /** Run every live match for n ticks; a loop that returns null ends its match. */
  tickMatches(n: number) {
    const ctx = { userId: '', username: '', env: {} } as nkruntime.Context, log = { info() {}, warn() {}, error() {}, debug() {} };
    for (let i = 0; i < n; i++) for (const [id, m] of [...this.matches]) {
      const r = this.matchHandlers.get(m.module)!.matchLoop(ctx, log, this, this.disp, ++m.tick, m.state, []);
      if (!r) this.matches.delete(id); else m.state = r.state;
    }
  }
}


export const ctxFor = (userId: string, env: Record<string, string> = {}): nkruntime.Context => ({ userId, username: `user_${userId.slice(0, 4)}`, env });
