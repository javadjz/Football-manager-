/** All revenue is net club income (€M), calibrated for offline leagues. */
export const COMMERCIAL_CONFIG = {
  maxFans: 213_456_783,
  initialFanExponent: 7,
  broadcastBase: 8,
  broadcastPerMillionFans: 0.50,
  rankFloor: 0.60,
  rankPremium: 0.80,
  annualShirtConversion: 0.008,
  netEurosPerShirt: 25,
  fanGrowthMin: -0.06,
  fanGrowthMax: 0.10,
  marketMultiplier: {
    ENG_1: 1, ESP_1: 0.90, ITA_1: 0.85, GER_1: 0.85,
    FRA_1: 0.80, POR_1: 0.55, NED_1: 0.55, IRN_1: 0.24,
  },
} as const;
