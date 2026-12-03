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
  interface LeaderboardRecord { ownerId: string; username?: string; score: number; rank: number; metadata?: Record<string, unknown> }
  interface LeaderboardRecordList { records?: LeaderboardRecord[]; ownerRecords?: LeaderboardRecord[] }
  interface ValidatedPurchase { productId: string; transactionId: string; seenBefore: boolean; purchaseTime?: number }
  interface ValidatePurchaseResponse { validatedPurchases?: ValidatedPurchase[] }
  interface Nakama {
    storageRead(reqs: StorageReadRequest[]): StorageObject[];
    storageWrite(reqs: StorageWriteRequest[]): { version: string }[];
    leaderboardCreate(id: string, authoritative: boolean, sortOrder?: 'ascending' | 'descending', operator?: 'best' | 'set' | 'incr' | 'decr', resetSchedule?: string | null, metadata?: Record<string, unknown> | null, enableRanks?: boolean): void;
    leaderboardRecordWrite(id: string, ownerId: string, username?: string, score?: number, subscore?: number, metadata?: Record<string, unknown> | null): LeaderboardRecord;
    leaderboardRecordsList(id: string, ownerIds?: string[] | null, limit?: number, cursor?: string, overrideExpiry?: number): LeaderboardRecordList;
    purchaseValidateApple(userId: string, receipt: string, persist?: boolean): ValidatePurchaseResponse;
    purchaseValidateGoogle(userId: string, receipt: string, persist?: boolean): ValidatePurchaseResponse;
  }
  type RpcFunction = (ctx: Context, logger: Logger, nk: Nakama, payload: string) => string | void;
  interface Initializer { registerRpc(id: string, fn: RpcFunction): void }
}
