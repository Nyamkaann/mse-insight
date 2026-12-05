/**
 * Тооцооллын тохиргоо: хөрвөх чадвар, factor жин, эрсдэлийн профайл, багцын хязгаарлалт.
 * Арга зүй: /methodology. Өөрчлөхдөө docs/assumptions.md-д тэмдэглэнэ.
 */
import type { LiquidityThresholds } from '../src/lib/core/metrics';
import type { FactorWeights } from '../src/lib/core/scoring';

/** MSE-д хөрвөх чадвар маш чухал: эдгээрээс доош бол "Хөрвөх чадвар сул" гэж тэмдэглэнэ */
export const LIQUIDITY: LiquidityThresholds = {
  minAvgValue30: 10_000_000, // 10 сая ₮ / өдөр
  minTradedDaysPct90: 0.6,
};

/** Сүүлийн тайлан ийм хуучин бол анхааруулна */
export const STALE_REPORT_MONTHS = 12;

export type RiskProfileId = 'conservative' | 'moderate' | 'aggressive';

export interface RiskProfile {
  id: RiskProfileId;
  label: string;
  description: string;
  weights: FactorWeights;
  /** Энэ профайлд хувьцаа сонгох хөрвөх чадварын доод босго */
  liquidity: LiquidityThresholds;
}

export const RISK_PROFILES: Record<RiskProfileId, RiskProfile> = {
  conservative: {
    id: 'conservative',
    label: 'Хамгаалалттай',
    description: 'Ногдол ашиг, санхүүгийн чанарт өндөр жин. Хөрвөх чадварын өндөр босго.',
    weights: { value: 0.15, quality: 0.3, dividend: 0.35, liquidity: 0.15, momentum: 0.05 },
    liquidity: { minAvgValue30: 20_000_000, minTradedDaysPct90: 0.7 },
  },
  moderate: {
    id: 'moderate',
    label: 'Тэнцвэртэй',
    description: 'Бүх factor-т тэнцвэртэй жин.',
    weights: { value: 0.2, quality: 0.25, dividend: 0.2, liquidity: 0.15, momentum: 0.2 },
    liquidity: { minAvgValue30: 10_000_000, minTradedDaysPct90: 0.6 },
  },
  aggressive: {
    id: 'aggressive',
    label: 'Эрсдэл даах',
    description: 'Үнэлгээ (value) болон моментумд өндөр жин.',
    weights: { value: 0.3, quality: 0.15, dividend: 0.05, liquidity: 0.1, momentum: 0.4 },
    liquidity: { minAvgValue30: 5_000_000, minTradedDaysPct90: 0.4 },
  },
};

export const PORTFOLIO_CONSTRAINTS = {
  maxWeight: 0.2, // нэг хувьцаа ≤ 20%
  maxSectorWeight: 0.4, // нэг салбар ≤ 40%
  minStocks: 5,
  maxStocks: 10,
} as const;

/** Backtest: нэг талын арилжааны шимтгэл (turnover дээр). docs/assumptions.md A15 */
export const BACKTEST = {
  costPerTrade: 0.005,
  profile: 'moderate' as RiskProfileId,
  /** Momentum (12 сар) тооцоход шаардлагатай түүх */
  warmupMonths: 12,
};
