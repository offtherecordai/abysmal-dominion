/**
 * Monetization guardrails. These are configuration, not afterthoughts: platform review (App Store 3.1.1,
 * Google Play payments policy) requires published gacha odds, several regions restrict paid random items,
 * and over-aggressive pop-ups measurably raise churn. Tune per market with remote config.
 */
export interface ComplianceConfig {
  /** ISO region code from the platform storefront. */
  region: string;
  /** Show odds on every randomized purchase / recruitment screen. */
  showOdds: boolean;
  /** Max contextual pop-ups shown per player per day. */
  popupDailyCap: number;
  /** Minimum minutes between any two pop-ups. */
  popupGlobalCooldownMin: number;
  /** Optional monthly spend cap (USD) for accounts flagged as minors by the platform; null = no cap. */
  minorMonthlyCapUsd: number | null;
  isMinor: boolean;
}

/** Regions where selling randomized items for real money is restricted. */
export const PAID_RANDOM_RESTRICTED = new Set(['BE', 'NL']);

export const DEFAULT_COMPLIANCE: ComplianceConfig = {
  region: 'GLOBAL', showOdds: true, popupDailyCap: 6, popupGlobalCooldownMin: 10, minorMonthlyCapUsd: 50, isMinor: false,
};

export const paidRandomAllowed = (c: ComplianceConfig) => !PAID_RANDOM_RESTRICTED.has(c.region);
