/**
 * Бодит санхүүгийн тайланд DPS байдаггүй тул FY үе бүрийн DPS-ийг бодит ногдол ашгийн
 * мэдэгдлээс (mse.mn) бөглөнө. Тайлант жил, давхардлын дүрэм нь core/dividends-тэй ижил.
 */
import { annualDps } from './core/dividends';
import type { Dividend, FinancialPeriod } from './data/schemas';

export function withDividendDps(
  periods: readonly FinancialPeriod[],
  dividends: readonly Dividend[],
  ticker: string,
): FinancialPeriod[] {
  const byYear = annualDps(dividends.filter((d) => d.ticker === ticker));
  return periods.map((p) => {
    const fy = /^FY(\d{4})$/.exec(p.period);
    if (!fy) return { ...p, dps: null };
    return { ...p, dps: byYear.get(Number(fy[1])) ?? 0 };
  });
}
