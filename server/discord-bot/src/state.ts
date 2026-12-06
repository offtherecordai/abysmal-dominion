/** What the bot remembers between restarts, in one small JSON file on the server (bot-data/state.json). */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Job } from './channels';

export interface BotState {
  /** Channel per job, per Discord server. */
  channels: Record<string, Partial<Record<Job, string>>>;
  /** Strike times per user (the last 24 hours count). */
  strikes: Record<string, number[]>;
  /** Patch notes already announced; undefined until the first run has recorded what exists. */
  postedNotes?: string[];
  /** Who was #1 on the power board at the last check. */
  topPower?: string;
  /** Whether the bot has announced that the game server is down. */
  serverDown?: boolean;
}

export class StateFile {
  data: BotState;
  constructor(private readonly path: string) {
    try { this.data = { channels: {}, strikes: {}, ...(JSON.parse(readFileSync(path, 'utf8')) as Partial<BotState>) }; }
    catch { this.data = { channels: {}, strikes: {} }; }
  }
  /** Written to a temporary file and renamed, so a crash mid-write never leaves a broken file. */
  save() {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(`${this.path}.tmp`, JSON.stringify(this.data, null, 1));
    renameSync(`${this.path}.tmp`, this.path);
  }
  /** Add a strike and return how many the user has in the window. */
  strike(userId: string, now: number, windowMs: number): number {
    const list = (this.data.strikes[userId] ?? []).filter((t) => now - t < windowMs);
    list.push(now);
    this.data.strikes[userId] = list;
    for (const [u, l] of Object.entries(this.data.strikes)) if (!l.some((t) => now - t < windowMs)) delete this.data.strikes[u];
    this.save();
    return list.length;
  }
}
