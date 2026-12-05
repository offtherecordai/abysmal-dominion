/**
 * The app's screens, split by area. Everything needed for the first paint (chrome, Dominion, map sheets, pop-up
 * frame) is re-exported here; the Store and the other screens load on first use through ui/lazy.ts.
 */
export * from './types';
export { DOCK_TABS, chips, grantLabel, legalLinks } from './common';
export { alertBar, alertRail, bottomDock, hudTop, questPill, queueCounts, queuesDrawer, surgeShort } from './hud';
export { baseView, previewModal } from './baseview';
export { mapView } from './mapview';
export { modalHtml } from './modals';
export { clampSquad } from './command';
export { lazy, lazyHtml, loadLazy, onLazyReady } from './lazy';
