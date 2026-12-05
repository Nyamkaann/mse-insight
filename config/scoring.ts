/**
 * Тооцооллын тохиргоо. Phase 5-д factor жин, эрсдэлийн профайл энд нэмэгдэнэ.
 */
import type { LiquidityThresholds } from '../src/lib/core/metrics';

/** MSE-д хөрвөх чадвар маш чухал: эдгээрээс доош бол "Хөрвөх чадвар сул" гэж тэмдэглэнэ */
export const LIQUIDITY: LiquidityThresholds = {
  minAvgValue30: 10_000_000, // 10 сая ₮ / өдөр
  minTradedDaysPct90: 0.6,
};

/** Сүүлийн тайлан ийм хуучин бол анхааруулна */
export const STALE_REPORT_MONTHS = 12;
