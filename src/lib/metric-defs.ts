/**
 * Үзүүлэлтүүдийн нэгдсэн тодорхойлолт: screener, харьцуулалт, дэлгэрэнгүй, tooltip бүгд эндээс.
 */
import type { StockMetricsRow } from './data/schemas';
import { abbreviateMNT, formatMNT, formatNumber, formatPercent } from './format';

export type MetricKey = Exclude<
  keyof StockMetricsRow,
  'ticker' | 'name' | 'sector' | 'sample' | 'basis' | 'priceDate' | 'negativeEarnings' | 'illiquid'
>;
export type MetricFormat =
  'money' | 'moneyShort' | 'percent' | 'percentSigned' | 'multiple' | 'number';

export interface MetricDef {
  key: MetricKey;
  label: string;
  short: string;
  format: MetricFormat;
  /** Харьцуулалтад: true = их нь сайн, false = бага нь сайн, null = чиглэлгүй */
  higherIsBetter: boolean | null;
  formula: string;
  /** Ханш эсвэл тайлангаас хамаарах (tooltip-д огноо харуулахад) */
  uses: Array<'price' | 'report' | 'trades'>;
  group:
    'Үнэлгээ' | 'Ашигт ажиллагаа' | 'Санхүүгийн бүтэц' | 'Ногдол ашиг' | 'Хөрвөх чадвар' | 'Ханш';
}

export const METRICS: readonly MetricDef[] = [
  {
    key: 'price',
    label: 'Ханш',
    short: 'Ханш',
    format: 'money',
    higherIsBetter: null,
    formula: 'Сүүлийн хаалтын ханш',
    uses: ['price'],
    group: 'Ханш',
  },
  {
    key: 'change1d',
    label: 'Өдрийн өөрчлөлт',
    short: '1ө %',
    format: 'percentSigned',
    higherIsBetter: null,
    formula: 'Хаалт ÷ өмнөх арилжааны өдрийн хаалт − 1',
    uses: ['price'],
    group: 'Ханш',
  },
  {
    key: 'marketCap',
    label: 'Зах зээлийн үнэлгээ',
    short: 'Үнэлгээ',
    format: 'moneyShort',
    higherIsBetter: null,
    formula: 'Ханш × Гаргасан хувьцааны тоо',
    uses: ['price', 'report'],
    group: 'Үнэлгээ',
  },
  {
    key: 'pe',
    label: 'Үнэ/Ашиг (P/E)',
    short: 'P/E',
    format: 'multiple',
    higherIsBetter: false,
    formula: 'Ханш ÷ EPS (TTM). EPS ≤ 0 бол тооцохгүй',
    uses: ['price', 'report'],
    group: 'Үнэлгээ',
  },
  {
    key: 'pb',
    label: 'Үнэ/Дансны үнэ (P/B)',
    short: 'P/B',
    format: 'multiple',
    higherIsBetter: false,
    formula: 'Ханш ÷ (Өөрийн хөрөнгө ÷ Хувьцааны тоо)',
    uses: ['price', 'report'],
    group: 'Үнэлгээ',
  },
  {
    key: 'eps',
    label: 'Нэгж хувьцааны ашиг (EPS)',
    short: 'EPS',
    format: 'money',
    higherIsBetter: true,
    formula: 'Цэвэр ашиг (TTM) ÷ Хувьцааны тоо',
    uses: ['report'],
    group: 'Ашигт ажиллагаа',
  },
  {
    key: 'epsGrowth',
    label: 'EPS-ийн өсөлт',
    short: 'EPS өсөлт',
    format: 'percentSigned',
    higherIsBetter: true,
    formula: 'EPS (сүүлийн FY) ÷ EPS (өмнөх FY) − 1',
    uses: ['report'],
    group: 'Ашигт ажиллагаа',
  },
  {
    key: 'roe',
    label: 'Өөрийн хөрөнгийн өгөөж (ROE)',
    short: 'ROE',
    format: 'percent',
    higherIsBetter: true,
    formula: 'Цэвэр ашиг (TTM) ÷ Өөрийн хөрөнгө',
    uses: ['report'],
    group: 'Ашигт ажиллагаа',
  },
  {
    key: 'roa',
    label: 'Нийт хөрөнгийн өгөөж (ROA)',
    short: 'ROA',
    format: 'percent',
    higherIsBetter: true,
    formula: 'Цэвэр ашиг (TTM) ÷ Нийт хөрөнгө',
    uses: ['report'],
    group: 'Ашигт ажиллагаа',
  },
  {
    key: 'netMargin',
    label: 'Цэвэр ашгийн маржин',
    short: 'Маржин',
    format: 'percent',
    higherIsBetter: true,
    formula: 'Цэвэр ашиг (TTM) ÷ Борлуулалт (TTM)',
    uses: ['report'],
    group: 'Ашигт ажиллагаа',
  },
  {
    key: 'debtToEquity',
    label: 'Өр/Өөрийн хөрөнгө',
    short: 'D/E',
    format: 'multiple',
    higherIsBetter: false,
    formula: 'Нийт өр ÷ Өөрийн хөрөнгө',
    uses: ['report'],
    group: 'Санхүүгийн бүтэц',
  },
  {
    key: 'dps',
    label: 'Ногдол ашиг/хувьцаа (DPS)',
    short: 'DPS',
    format: 'money',
    higherIsBetter: true,
    formula: 'Сүүлийн бүтэн жилийн нэгж хувьцаанд ногдох ногдол ашиг',
    uses: ['report'],
    group: 'Ногдол ашиг',
  },
  {
    key: 'dividendYield',
    label: 'Ногдол ашгийн өгөөж',
    short: 'Өгөөж',
    format: 'percent',
    higherIsBetter: true,
    formula: 'DPS ÷ Ханш',
    uses: ['price', 'report'],
    group: 'Ногдол ашиг',
  },
  {
    key: 'payoutRatio',
    label: 'Хуваарилалтын хувь (payout)',
    short: 'Payout',
    format: 'percent',
    higherIsBetter: null,
    formula: 'DPS ÷ EPS',
    uses: ['report'],
    group: 'Ногдол ашиг',
  },
  {
    key: 'avgValue30',
    label: '30 өдрийн дундаж арилжаа',
    short: 'Арилжаа 30ө',
    format: 'moneyShort',
    higherIsBetter: true,
    formula: 'Сүүлийн 30 арилжааны өдрийн нийт дүн ÷ 30 (арилжаагүй өдөр = 0)',
    uses: ['trades'],
    group: 'Хөрвөх чадвар',
  },
  {
    key: 'avgValue90',
    label: '90 өдрийн дундаж арилжаа',
    short: 'Арилжаа 90ө',
    format: 'moneyShort',
    higherIsBetter: true,
    formula: 'Сүүлийн 90 арилжааны өдрийн нийт дүн ÷ 90',
    uses: ['trades'],
    group: 'Хөрвөх чадвар',
  },
  {
    key: 'tradedDaysPct90',
    label: 'Арилжаа хийгдсэн өдөр',
    short: 'Арилж. өдөр',
    format: 'percent',
    higherIsBetter: true,
    formula: '90 арилжааны өдрөөс арилжаа хийгдсэн өдрийн хувь',
    uses: ['trades'],
    group: 'Хөрвөх чадвар',
  },
  {
    key: 'high52',
    label: '52 долоо хоногийн дээд',
    short: '52д дээд',
    format: 'money',
    higherIsBetter: null,
    formula: 'Сүүлийн 365 хоногийн хамгийн их ханш',
    uses: ['price'],
    group: 'Ханш',
  },
  {
    key: 'low52',
    label: '52 долоо хоногийн доод',
    short: '52д доод',
    format: 'money',
    higherIsBetter: null,
    formula: 'Сүүлийн 365 хоногийн хамгийн бага ханш',
    uses: ['price'],
    group: 'Ханш',
  },
  {
    key: 'return6m',
    label: '6 сарын өгөөж',
    short: '6с',
    format: 'percentSigned',
    higherIsBetter: true,
    formula: 'Хаалт ÷ 6 сарын өмнөх хаалт − 1',
    uses: ['price'],
    group: 'Ханш',
  },
  {
    key: 'return12m',
    label: '12 сарын өгөөж',
    short: '12с',
    format: 'percentSigned',
    higherIsBetter: true,
    formula: 'Хаалт ÷ 12 сарын өмнөх хаалт − 1',
    uses: ['price'],
    group: 'Ханш',
  },
] as const;

export const METRIC_BY_KEY = Object.fromEntries(METRICS.map((m) => [m.key, m])) as Record<
  MetricKey,
  MetricDef
>;

export function formatMetric(value: number | null | undefined, format: MetricFormat): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  switch (format) {
    case 'money':
      return formatMNT(value, { max: value >= 100 ? 0 : 2 });
    case 'moneyShort':
      return abbreviateMNT(value);
    case 'percent':
      return formatPercent(value, { digits: 1 });
    case 'percentSigned':
      return formatPercent(value, { digits: 1, signed: true });
    case 'multiple':
      return `${formatNumber(value, { min: 1, max: 1 })}x`;
    case 'number':
      return formatNumber(value);
  }
}

/** Tooltip-ийн эх сурвалжийн мөр */
export function metricSourceNote(
  def: MetricDef,
  row: Pick<StockMetricsRow, 'priceDate' | 'basis'>,
): string[] {
  const lines: string[] = [];
  if (def.uses.includes('price') && row.priceDate) lines.push(`Ханш: ${row.priceDate} хаалт`);
  if (def.uses.includes('report') && row.basis.ttm) {
    lines.push(
      `Тайлан: ${row.basis.ttm}${row.basis.publishedAt ? ` (нийтлэгдсэн ${row.basis.publishedAt})` : ''}`,
    );
  }
  if (def.uses.includes('trades') && row.priceDate) lines.push(`Арилжаа: ${row.priceDate} хүртэл`);
  return lines;
}

export const DEFAULT_SCREENER_COLUMNS: MetricKey[] = [
  'price',
  'change1d',
  'marketCap',
  'pe',
  'pb',
  'roe',
  'dividendYield',
  'debtToEquity',
  'avgValue30',
];
