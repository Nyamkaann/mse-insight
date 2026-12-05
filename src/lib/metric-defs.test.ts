import { describe, expect, it } from 'vitest';
import { formatMetric, METRIC_BY_KEY, METRICS, metricSourceNote } from './metric-defs';

describe('metric definitions', () => {
  it('has unique keys and a formula for each metric', () => {
    expect(new Set(METRICS.map((m) => m.key)).size).toBe(METRICS.length);
    expect(METRICS.every((m) => m.formula.length > 5)).toBe(true);
  });

  it('formats values by type', () => {
    expect(formatMetric(12.345, 'multiple')).toBe('12.3x');
    expect(formatMetric(0.1234, 'percent')).toBe('12.3%');
    expect(formatMetric(-0.05, 'percentSigned')).toBe('−5.0%');
    expect(formatMetric(1_200_000_000, 'moneyShort')).toBe('1.2 тэрбум ₮');
    expect(formatMetric(1234.4, 'money')).toBe('1,234 ₮');
    expect(formatMetric(12.345, 'money')).toBe('12.35 ₮');
    expect(formatMetric(7, 'number')).toBe('7');
    expect(formatMetric(null, 'percent')).toBe('—');
  });

  it('builds source notes from basis', () => {
    const row = {
      priceDate: '2026-12-04',
      basis: {
        ttm: 'FY2025',
        balance: 'FY2025',
        publishedAt: '2026-02-15',
        periodEnd: '2025-12-31',
      },
    };
    expect(metricSourceNote(METRIC_BY_KEY.pe, row)).toEqual([
      'Ханш: 2026-12-04 хаалт',
      'Тайлан: FY2025 (нийтлэгдсэн 2026-02-15)',
    ]);
    expect(metricSourceNote(METRIC_BY_KEY.avgValue30, row)).toEqual(['Арилжаа: 2026-12-04 хүртэл']);
  });
});
