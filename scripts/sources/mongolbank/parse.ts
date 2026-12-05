/**
 * Монголбанкны `POST /mn/<page>/data` JSON хариуг задлах pure функцууд.
 * Тоонууд "3,613.08" гэх мэт string хэлбэртэй ирдэг. Алдааны үед success:false-ийг HTTP 200-тай буцаадаг.
 */
import { z } from 'zod';
import { parseNumber } from '../../../src/lib/core/normalize';

const envelope = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ success: z.literal(true), data: z.array(item) });

const errorEnvelope = z.object({ success: z.literal(false), data: z.string() });

export class SourceResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceResponseError';
  }
}

function unwrap<T extends z.ZodTypeAny>(raw: unknown, item: T): z.infer<T>[] {
  const err = errorEnvelope.safeParse(raw);
  if (err.success) throw new SourceResponseError(`mongolbank: ${err.data.data}`);
  return envelope(item).parse(raw).data;
}

const numStr = z.union([z.string(), z.number(), z.null()]);
const pct = (v: string | number | null | undefined): number | null => {
  const n = parseNumber(v ?? null);
  return n === null ? null : Math.round(n * 1e6) / 1e8; // 12.00 → 0.12 (хөвөгч цэгийн алдааг тойруулна)
};

/** Сайтад ашиглах валютууд */
export const FX_CURRENCIES = ['USD', 'EUR', 'CNY', 'JPY', 'RUB', 'KRW', 'GBP'] as const;

export function parseFx(raw: unknown): Array<{ date: string; rates: Record<string, number> }> {
  const rows = unwrap(raw, z.object({ RATE_DATE: z.string() }).catchall(numStr));
  return rows
    .map((row) => {
      const rates: Record<string, number> = {};
      for (const c of FX_CURRENCIES) {
        const v = parseNumber((row as Record<string, string | number | null>)[c] ?? null);
        if (v !== null && v > 0) rates[c] = v;
      }
      return { date: row.RATE_DATE.slice(0, 10), rates };
    })
    .filter((p) => Object.keys(p.rates).length > 0);
}

export function parsePolicyRate(raw: unknown) {
  const rows = unwrap(
    raw,
    z.object({
      EFFECTIVE_FROM: z.string(),
      POLICY_RATE: numStr,
      REPO: numStr.optional(),
      OVERNIGHT_DEPOSIT: numStr.optional(),
      OVERNIGHT_REPO: numStr.optional(),
    }),
  );
  return rows
    .map((r) => ({
      effectiveFrom: r.EFFECTIVE_FROM.slice(0, 10),
      policyRate: pct(r.POLICY_RATE),
      repo: pct(r.REPO),
      overnightDeposit: pct(r.OVERNIGHT_DEPOSIT),
      overnightRepo: pct(r.OVERNIGHT_REPO),
    }))
    .filter((r): r is typeof r & { policyRate: number } => r.policyRate !== null);
}

export function parseInflation(raw: unknown) {
  const rows = unwrap(
    raw,
    z.object({
      STAT_DATE: z.string(),
      STATE_YEARLY: numStr,
      STATE_MONTHLY: numStr.optional(),
      STATE_FROM_BEGINNING_OF_YEAR: numStr.optional(),
      CORE_ULS_YEARLY: numStr.optional(),
      UB_YEARLY: numStr.optional(),
    }),
  );
  return rows
    .map((r) => ({
      month: r.STAT_DATE.slice(0, 7),
      yoy: pct(r.STATE_YEARLY),
      mom: pct(r.STATE_MONTHLY),
      ytd: pct(r.STATE_FROM_BEGINNING_OF_YEAR),
      coreYoy: pct(r.CORE_ULS_YEARLY),
      ulaanbaatarYoy: pct(r.UB_YEARLY),
    }))
    .filter((r): r is typeof r & { yoy: number } => r.yoy !== null);
}
