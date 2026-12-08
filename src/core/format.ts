export function fmtNum(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return Math.floor(n).toLocaleString('en-US');
}
/** A squad's live dredging line: lifted so far / hold, and the yield per hour (`perMs` units a millisecond since `from`). */
export function dredgeLine(from: number, perMs: number, total: number, now: number): string {
  const lifted = Math.max(0, Math.min(total, (now - from) * perMs));
  return `Dredging ${fmtNum(Math.floor(lifted))} / ${fmtNum(total)} · ${fmtNum(Math.round(perMs * 3_600_000))}/hr`;
}
export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.ceil(sec));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s.toString().padStart(2, '0')}s`;
  return `${s}s`;
}
/** Countdown clock: "4:07", or "1:04:07" past an hour. */
export function fmtClock(sec: number): string {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
/** Short ETA: "3h 20m", "45m", "under 1m". */
export function fmtEta(sec: number): string {
  const m = Math.ceil(Math.max(0, sec) / 60);
  if (m <= 0) return 'now';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r}m`;
}
/** Short form for the top resource bar: 1,500 → 1.5K, 12,345 → 12.3K, 123,456 → 123K. */
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  const unit = (d: number, u: string) => { const v = n / d; return (Math.abs(v) >= 100 ? Math.floor(v).toString() : (Math.floor(v * 10) / 10).toString()) + u; };
  if (a >= 1e9) return unit(1e9, 'B');
  if (a >= 1e6) return unit(1e6, 'M');
  if (a >= 1e3) return unit(1e3, 'K');
  return Math.floor(n).toString();
}
