/**
 * stat.mongolbank.mn `indicator/data` хариуг задлах.
 * Сар бүрийн утга "'2025-01#3'": "11.83" хэлбэрийн түлхүүртэй ирдэг (#3 = сар).
 */
import { z } from 'zod';
import { parseNumber } from '../../../src/lib/core/normalize';

const response = z.object({
  success: z.literal(true),
  result: z.object({ report: z.array(z.record(z.string(), z.unknown())) }),
});

/** Хадгаламжийн үлдэгдэлд жигнэсэн дундаж хүү (төгрөг), report 142 */
export const DEPOSIT_RATE = {
  reportId: 142,
  parentId: 140,
  indicatorId: '84982',
  name: 'Нийт хадгаламжийн үлдэгдэлд жигнэж тооцсон хүү (төгрөг)',
} as const;

export function parseMonthlyIndicator(
  raw: unknown,
  indicatorId: string,
): Array<{ month: string; rate: number }> {
  const { result } = response.parse(raw);
  const row = result.report.find((r) => String(r.ID_T ?? r.INDICATOR_ID_D) === indicatorId);
  if (!row) throw new Error(`stat.mongolbank: indicator ${indicatorId} not in response`);
  const out: Array<{ month: string; rate: number }> = [];
  for (const [key, value] of Object.entries(row)) {
    const m = /^'?(\d{4})-(\d{2})#3'?$/.exec(key);
    if (!m) continue;
    const n = parseNumber(value as string | number | null);
    if (n === null) continue;
    out.push({ month: `${m[1]}-${m[2]}`, rate: Math.round(n * 1e6) / 1e8 });
  }
  return out.sort((a, b) => a.month.localeCompare(b.month));
}

export function buildIndicatorRequest(opts: {
  reportId: number;
  parentId: number;
  indicatorId: string;
  start: { year: number; month: number };
  end: { year: number; month: number };
}) {
  return {
    id: opts.reportId,
    parentId: opts.parentId,
    rCheck: 1,
    cycle_data: {
      interval: '3', // сар
      year_start: String(opts.start.year),
      mq_start: String(opts.start.month),
      day_start: '1',
      year_end: String(opts.end.year),
      mq_end: String(opts.end.month),
      day_end: '1',
    },
    indicators: [opts.indicatorId],
  };
}
