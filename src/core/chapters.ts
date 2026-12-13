/**
 * When each Depths mode opens (by story chapter). The Depths screen shows the same thresholds; the command
 * dispatcher (core/commands.ts) enforces them, so a mode stays shut on the server too, not just hidden.
 */
export const OPENS = { sonar: 2, crucible: 2, dive: 3, trial: 3, citadel: 4, programs: 4 } as const;
/** Commands that belong to a gated mode, and the chapter it opens in. */
export const CHAPTER_GATE: Record<string, number> = {
  osonar: OPENS.sonar, oclaw: OPENS.sonar, odescend: OPENS.sonar,
  ocruciblesquad: OPENS.crucible, ocruciblerefresh: OPENS.crucible, ocruciblepass: OPENS.crucible, ocrucible: OPENS.crucible, ocrucibleshop: OPENS.crucible, ocruciblepay: OPENS.crucible,
  odive: OPENS.dive, odivesquad: OPENS.dive, odivenode: OPENS.dive, odiverelic: OPENS.dive, odivevent: OPENS.dive, odivebox: OPENS.dive, odiveabandon: OPENS.dive, odiveshop: OPENS.dive,
  otrial: OPENS.trial, oblitz: OPENS.trial,
};
