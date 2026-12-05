/**
 * The Trench Map (./seamap, with its terrain) is a separate chunk: main.ts loads it when the browser is idle after
 * start-up, or at once when the map is opened first. Until it has arrived `sea.mod` is null and the map screen
 * shows a short loading panel.
 */
export const sea: { mod: typeof import('./seamap') | null } = { mod: null };
