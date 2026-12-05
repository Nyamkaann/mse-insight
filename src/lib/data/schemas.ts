/**
 * data/** болон public/data/** доторх JSON файлуудын zod schema.
 * Scraper бичихээс өмнө, сайт уншихдаа хоёуланд нь ашиглана (нэг эх сурвалж).
 * Хувь, хүүг бутархайгаар хадгална (0.12 = 12%).
 */
import { z } from 'zod';

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
export const isoMonth = z.string().regex(/^\d{4}-\d{2}$/, 'YYYY-MM');
export const isoDateTime = z.string().datetime({ offset: true });
export const ticker = z.string().regex(/^[A-Z0-9]{2,6}$/);
const rate = z.number().min(-1).max(5); // бутархай, -100% .. 500%

/** Бүх файлд байх нийтлэг meta */
export const fileMeta = z.object({
  source: z.string().min(1),
  sourceUrl: z.string().url(),
  fetchedAt: isoDateTime,
  /** true бол бодит биш жишээ өгөгдөл (UI-д тод тэмдэглэнэ) */
  sample: z.boolean().optional(),
});

// ---------- Үнэт цаас ----------
export const security = z.object({
  /** open.mse.mn дотоод id */
  openMseId: z.number().int().positive(),
  ticker,
  name: z.string().min(1),
  /** normalizeCompanyName()-ийн үр дүн, эх сурвалж хоорондын тааруулалтад */
  aliases: z.array(z.string().min(1)).min(1),
  sector: z.string().nullable().optional(),
});
export const securitiesFile = fileMeta.extend({ securities: z.array(security).min(1) });

// ---------- Макро ----------
export const fxPoint = z.object({
  date: isoDate,
  rates: z.record(z.string().regex(/^[A-Z]{3}$/), z.number().positive()),
});
export const fxFile = fileMeta.extend({ base: z.literal('MNT'), series: z.array(fxPoint).min(1) });

export const policyRateChange = z.object({
  effectiveFrom: isoDate,
  policyRate: rate,
  repo: rate.nullable(),
  overnightDeposit: rate.nullable(),
  overnightRepo: rate.nullable(),
});
export const policyRateFile = fileMeta.extend({ changes: z.array(policyRateChange).min(1) });

export const inflationPoint = z.object({
  month: isoMonth,
  yoy: rate,
  mom: rate.nullable(),
  ytd: rate.nullable(),
  coreYoy: rate.nullable(),
  ulaanbaatarYoy: rate.nullable(),
});
export const inflationFile = fileMeta.extend({ monthly: z.array(inflationPoint).min(1) });

export const depositRatePoint = z.object({ month: isoMonth, rate });
export const depositRateFile = fileMeta.extend({
  indicator: z.string(),
  monthly: z.array(depositRatePoint).min(1),
});

export const gdpPoint = z.object({ period: z.string().regex(/^\d{4}(-Q[1-4])?$/), realGrowth: rate });
export const gdpFile = fileMeta.extend({ points: z.array(gdpPoint) });

// ---------- Ногдол ашиг ----------
export const dividend = z.object({
  /** Тогтвортой түлхүүр: sourceUrl-ийн slug */
  id: z.string().min(1),
  ticker: ticker.nullable(),
  company: z.string().min(1),
  /** "FY2025" (бүтэн жил) эсвэл "2026H1" */
  period: z.string().regex(/^(FY\d{4}|\d{4}H[12])$/).nullable(),
  /** ₮ / хувьцаа */
  dps: z.number().positive(),
  totalAmount: z.number().positive().nullable(),
  recordDate: isoDate.nullable(),
  payBy: isoDate.nullable(),
  announcedAt: isoDate,
  sourceUrl: z.string().url(),
});
export const dividendsFile = fileMeta.extend({ dividends: z.array(dividend) });

// ---------- Мэдээлэл ил тод болгол (open.mse.mn) ----------
export const disclosure = z.object({
  openMseId: z.number().int().positive(),
  company: z.string().min(1),
  ticker: ticker.nullable(),
  categoryId: z.number().int(),
  category: z.string(),
  date: isoDate,
});
export const disclosuresFile = fileMeta.extend({ items: z.array(disclosure) });

// ---------- Live ханш ----------
export const quote = z.object({
  ticker,
  price: z.number().positive(),
  prevClose: z.number().positive().nullable(),
  change: z.number().nullable(),
  changePct: z.number().nullable(),
  volume: z.number().nonnegative().nullable(),
  value: z.number().nonnegative().nullable(),
});
export const quotesFile = fileMeta.extend({ asOf: isoDateTime, quotes: z.array(quote) });

// ---------- Job төлөв ----------
export const sourceStatus = z.object({
  ok: z.boolean(),
  at: isoDateTime,
  changed: z.boolean().optional(),
  records: z.number().int().nonnegative().optional(),
  error: z.string().optional(),
});
export const jobStatus = z.object({
  lastRun: isoDateTime,
  lastSuccess: isoDateTime.nullable(),
  ok: z.boolean(),
  sources: z.record(z.string(), sourceStatus),
});
export const statusFile = z.object({ jobs: z.record(z.string(), jobStatus) });

export type Security = z.infer<typeof security>;
export type SecuritiesFile = z.infer<typeof securitiesFile>;
export type FxFile = z.infer<typeof fxFile>;
export type PolicyRateFile = z.infer<typeof policyRateFile>;
export type InflationFile = z.infer<typeof inflationFile>;
export type DepositRateFile = z.infer<typeof depositRateFile>;
export type GdpFile = z.infer<typeof gdpFile>;
export type Dividend = z.infer<typeof dividend>;
export type DividendsFile = z.infer<typeof dividendsFile>;
export type Disclosure = z.infer<typeof disclosure>;
export type DisclosuresFile = z.infer<typeof disclosuresFile>;
export type Quote = z.infer<typeof quote>;
export type QuotesFile = z.infer<typeof quotesFile>;
export type StatusFile = z.infer<typeof statusFile>;
export type JobStatus = z.infer<typeof jobStatus>;
export type SourceStatus = z.infer<typeof sourceStatus>;
