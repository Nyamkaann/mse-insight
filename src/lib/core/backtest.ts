/**
 * Backtest: pure функцууд. Сонголтын функц нь зөвхөн asOf-оос өмнөх өгөгдлийг ашиглах үүрэгтэй
 * (look-ahead bias-гүй). Энд зөвхөн гүйцэтгэл, шимтгэл, статистикийг тооцно.
 */

export interface PerformanceStats {
  months: number;
  totalReturn: number;
  cagr: number | null;
  /** Жилийн хэлбэлзэл: сарын өгөөжийн stdev × √12 */
  volatility: number | null;
  /** Хамгийн их уналт (сөрөг бутархай) */
  maxDrawdown: number;
}

export function equityCurve(returns: readonly number[], start = 100): number[] {
  const out = [start];
  for (const r of returns) out.push(out.at(-1)! * (1 + r));
  return out;
}

export function maxDrawdown(curve: readonly number[]): number {
  let peak = -Infinity;
  let mdd = 0;
  for (const v of curve) {
    peak = Math.max(peak, v);
    mdd = Math.min(mdd, v / peak - 1);
  }
  return mdd;
}

export function performanceStats(monthlyReturns: readonly number[]): PerformanceStats {
  const n = monthlyReturns.length;
  const curve = equityCurve(monthlyReturns, 1);
  const total = curve.at(-1)! - 1;
  let vol: number | null = null;
  if (n >= 2) {
    const mean = monthlyReturns.reduce((s, r) => s + r, 0) / n;
    const variance = monthlyReturns.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1);
    vol = Math.sqrt(variance) * Math.sqrt(12);
  }
  return {
    months: n,
    totalReturn: total,
    cagr: n >= 12 ? (1 + total) ** (12 / n) - 1 : null,
    volatility: vol,
    maxDrawdown: maxDrawdown(curve),
  };
}

export interface BacktestPeriod {
  date: string;
  /** Дараагийн rebalance хүртэлх өгөөж (шимтгэл хассан) */
  ret: number;
  turnover: number;
  holdings: Record<string, number>;
}

/**
 * Rebalance огноо бүрт жинг сонгож, дараагийн огноо хүртэл барина.
 * Ханш байхгүй хувьцааг (арилжаагүй) өгөөж 0 гэж үзнэ.
 * turnover = Σ|w_new − w_drifted| / 2, шимтгэл = turnover × 2 × costPerTrade.
 */
export function runBacktest(opts: {
  dates: readonly string[];
  select: (asOf: string) => Map<string, number>;
  priceAt: (ticker: string, date: string) => number | null;
  costPerTrade: number;
}): BacktestPeriod[] {
  const { dates, select, priceAt, costPerTrade } = opts;
  const periods: BacktestPeriod[] = [];
  let drifted = new Map<string, number>();
  for (let i = 0; i < dates.length - 1; i++) {
    const d0 = dates[i]!;
    const d1 = dates[i + 1]!;
    const target = select(d0);
    const names = new Set([...target.keys(), ...drifted.keys()]);
    let turnover = 0;
    for (const t of names) turnover += Math.abs((target.get(t) ?? 0) - (drifted.get(t) ?? 0));
    turnover /= 2;

    let gross = 0;
    const next = new Map<string, number>();
    for (const [t, w] of target) {
      const p0 = priceAt(t, d0);
      const p1 = priceAt(t, d1);
      const r = p0 && p1 ? p1 / p0 - 1 : 0;
      gross += w * r;
      next.set(t, w * (1 + r));
    }
    const cashW = 1 - [...target.values()].reduce((s, w) => s + w, 0);
    const cost = turnover * 2 * costPerTrade;
    const ret = gross - cost;
    const totalAfter = [...next.values()].reduce((s, v) => s + v, 0) + cashW;
    drifted = new Map([...next].map(([t, v]) => [t, totalAfter > 0 ? v / totalAfter : 0]));
    periods.push({ date: d0, ret, turnover, holdings: Object.fromEntries(target) });
  }
  return periods;
}

/** Сар бүрийн эхний арилжааны өдөр (огнооны жагсаалтаас) */
export function firstTradingDayOfMonths(tradingDays: readonly string[]): string[] {
  const out: string[] = [];
  let last = '';
  for (const d of [...tradingDays].sort()) {
    const m = d.slice(0, 7);
    if (m !== last) {
      out.push(d);
      last = m;
    }
  }
  return out;
}
