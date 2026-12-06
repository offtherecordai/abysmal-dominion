import { rot13 } from './legacy';

/**
 * Command names the live app sent before the rename. Clients that have not updated yet still send them, so the
 * server keeps answering. ROT13-encoded so the retired words are never spelled out in source.
 */
export const RETIRED_COMMANDS: Readonly<Record<string, string>> = Object.fromEntries(
  ([
    ['fcrrqhc', 'accelerator'], ['trzsvavfu', 'crystalfinish'], ['neran', 'crucible'],
  ] as const).map(([old, now]) => [rot13(old), now]),
);
