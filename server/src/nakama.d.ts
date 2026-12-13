/**
 * The small slice of the Nakama server-runtime API this module uses (Nakama 3.x JavaScript runtime).
 * Kept local so the build needs no extra dependency; names and shapes follow heroiclabs/nakama-common.
 */
declare namespace nkruntime {
  interface Context { userId: string; username: string; env: Record<string, string>; [k: string]: unknown }
  interface Logger { info(f: string, ...a: unknown[]): void; warn(f: string, ...a: unknown[]): void; error(f: string, ...a: unknown[]): void; debug(f: string, ...a: unknown[]): void }
  interface StorageReadRequest { collection: string; key: string; userId: string }
  interface StorageObject { collection: string; key: string; userId: string; value: Record<string, unknown>; version: string }
  interface StorageWriteRequest {
    collection: string; key: string; userId: string; value: Record<string, unknown>;
    version?: string; permissionRead?: 0 | 1 | 2; permissionWrite?: 0 | 1;
  }
  interface LeaderboardRecord { ownerId: string; username?: string; score: number; subscore?: number; rank: number; metadata?: Record<string, unknown> }
  interface LeaderboardRecordList { records?: LeaderboardRecord[]; ownerRecords?: LeaderboardRecord[]; nextCursor?: string }
  interface ValidatedPurchase { productId: string; transactionId: string; seenBefore: boolean; purchaseTime?: number }
  interface ValidatePurchaseResponse { validatedPurchases?: ValidatedPurchase[] }
  interface Nakama {
    storageRead(reqs: StorageReadRequest[]): StorageObject[];
    storageWrite(reqs: StorageWriteRequest[]): { version: string }[];
    /** Outbound HTTP (used only for the optional avatar moderation service). */
    /** Signs a JWT (RS256 for the Firebase service account). */
    jwtGenerate?(algorithm: string, signingKey: string, claims: Record<string, string | number>): string;
    hmacSha256Hash?(input: string, key: string): ArrayBuffer;
    binaryToString?(data: ArrayBuffer): string;
    base16Encode?(input: string | ArrayBuffer): string;
    httpRequest?(url: string, method: 'get' | 'post', headers?: Record<string, string>, body?: string, timeout?: number): { code: number; headers?: Record<string, string>; body?: string };
    leaderboardCreate(id: string, authoritative: boolean, sortOrder?: 'ascending' | 'descending', operator?: 'best' | 'set' | 'incr' | 'decr', resetSchedule?: string | null, metadata?: Record<string, unknown> | null, enableRanks?: boolean): void;
    leaderboardRecordWrite(id: string, ownerId: string, username?: string, score?: number, subscore?: number, metadata?: Record<string, unknown> | null): LeaderboardRecord;
    leaderboardRecordsList(id: string, ownerIds?: string[] | null, limit?: number, cursor?: string, overrideExpiry?: number): LeaderboardRecordList;
    leaderboardRecordsHaystack(id: string, ownerId: string, limit: number, cursor?: string, overrideExpiry?: number): LeaderboardRecordList;
    groupCreate(userId: string, name: string, creatorId?: string | null, lang?: string | null, description?: string | null, avatarURL?: string | null, open?: boolean | null, metadata?: Record<string, unknown> | null, limit?: number | null): Group;
    groupDelete(groupId: string): void;
    groupsList(name?: string, langTag?: string, open?: boolean, members?: number, limit?: number, cursor?: string): { groups?: Group[]; cursor?: string };
    groupsGetId(groupIds: string[]): Group[];
    groupUserJoin(groupId: string, userId: string, username: string): void;
    groupUserLeave(groupId: string, userId: string, username: string): void;
    groupUsersList(groupId: string, limit?: number, state?: number, cursor?: string): { groupUsers?: GroupUser[]; cursor?: string };
    groupUsersPromote(groupId: string, userIds: string[], callerId?: string): void;
    groupUsersKick(groupId: string, userIds: string[], callerId?: string): void;
    groupUpdate(groupId: string, userId: string | null, name?: string | null, creatorId?: string | null, lang?: string | null, description?: string | null, avatarURL?: string | null, open?: boolean | null, metadata?: Record<string, unknown> | null, limit?: number | null): void;
    userGroupsList(userId: string, limit?: number, state?: number, cursor?: string): { userGroups?: { group: Group; state: number }[]; cursor?: string };
    channelIdBuild(sender: string, target: string, chanType: number): string;
    channelMessageSend(channelId: string, content?: Record<string, unknown>, senderId?: string, senderUsername?: string, persist?: boolean): { channelId: string; messageId: string };
    channelMessagesList(channelId: string, limit?: number, forward?: boolean, cursor?: string): { messages?: ChannelMessage[]; nextCursor?: string; prevCursor?: string };
    notificationsSend(notifications: NotificationRequest[]): void;
    purchaseValidateApple(userId: string, receipt: string, persist?: boolean): ValidatePurchaseResponse;
    purchaseValidateGoogle(userId: string, receipt: string, persist?: boolean): ValidatePurchaseResponse;
    leaderboardRecordDelete(id: string, ownerId: string): void;
    accountDeleteId(userId: string, recorded?: boolean): void;
    /** Authoritative matches (the Hadal War, server/src/hadal.ts). */
    matchCreate(module: string, params?: Record<string, unknown>): string;
    matchSignal(matchId: string, data: string): string;
  }
  interface Presence { userId: string; sessionId: string; username: string; node: string }
  interface MatchMessage { sender: Presence; opCode: number; data: ArrayBuffer }
  interface MatchDispatcher { broadcastMessage(opCode: number, data?: string | null, presences?: Presence[] | null, sender?: Presence | null, reliable?: boolean): void; matchLabelUpdate(label: string): void }
  interface MatchHandler<S = unknown> {
    matchInit: (ctx: Context, logger: Logger, nk: Nakama, params: Record<string, unknown>) => { state: S; tickRate: number; label: string };
    matchJoinAttempt: (ctx: Context, logger: Logger, nk: Nakama, dispatcher: MatchDispatcher, tick: number, state: S, presence: Presence, metadata: Record<string, unknown>) => { state: S; accept: boolean; rejectMessage?: string } | null;
    matchJoin: (ctx: Context, logger: Logger, nk: Nakama, dispatcher: MatchDispatcher, tick: number, state: S, presences: Presence[]) => { state: S } | null;
    matchLeave: (ctx: Context, logger: Logger, nk: Nakama, dispatcher: MatchDispatcher, tick: number, state: S, presences: Presence[]) => { state: S } | null;
    matchLoop: (ctx: Context, logger: Logger, nk: Nakama, dispatcher: MatchDispatcher, tick: number, state: S, messages: MatchMessage[]) => { state: S } | null;
    matchTerminate: (ctx: Context, logger: Logger, nk: Nakama, dispatcher: MatchDispatcher, tick: number, state: S, graceSeconds: number) => { state: S } | null;
    matchSignal: (ctx: Context, logger: Logger, nk: Nakama, dispatcher: MatchDispatcher, tick: number, state: S, data: string) => { state: S; data?: string } | null;
  }
  interface NotificationRequest { userId: string; subject: string; content: Record<string, unknown>; code: number; senderId?: string; persistent?: boolean }
  interface Group { id: string; creatorId: string; name: string; description: string; open: boolean; edgeCount: number; maxCount: number; metadata: Record<string, unknown> }
  interface GroupUser { user: { userId: string; username: string }; state: number }
  interface ChannelMessage { channelId?: string; messageId?: string; senderId?: string; username?: string; content?: string; createTime?: number }
  interface StorageObjectList { objects?: StorageObject[]; cursor?: string }
  type RpcFunction = (ctx: Context, logger: Logger, nk: Nakama, payload: string) => string | void;
  interface Initializer { registerRpc(id: string, fn: RpcFunction): void; registerMatch<S>(name: string, handler: MatchHandler<S>): void }
}
