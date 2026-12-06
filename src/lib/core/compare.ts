/**
 * Харьцуулалтын dashboard-ийн тооцоолол: pure функцууд.
 * Үе: FY2021..FY2025 (жилийн эцсийн ханш + бүтэн жилийн тайлан) ба "now" (TTM, сүүлийн хаалт).
 */
import type { FinancialPeriod } from '../data/schemas';
import { median, safeDiv } from './metrics';

export const SNAPSHOT_KEYS = [
  'marketCap',
  'netIncome',
  'pe',
  'pb',
  'roe',
  'dividendYield',
  'epsGrowth',
  'netMargin',
  'debtToEquity',
  'totalEquity',
  'totalAssets',
  'npl',
] as const;
export type SnapshotKey = (typeof SNAPSHOT_KEYS)[number];
export type Snapshot = Record<SnapshotKey, number | null>;
export type BaseMode = 'prev' | 'avg5';

/** Өөрчлөлтийг хувиар биш, пунктээр (п.п.) харуулах хувь хэмжээст үзүүлэлтүүд */
export const POINT_CHANGE_KEYS: ReadonlySet<SnapshotKey> = new Set([
  'roe',
  'dividendYield',
  'epsGrowth',
  'netMargin',
  'npl',
]);
/** Нийлбэрээр нэгтгэж болох (дугуй chart-д тохирох) үзүүлэлтүүд */
export const ADDITIVE_KEYS: ReadonlySet<SnapshotKey> = new Set([
  'marketCap',
  'netIncome',
  'totalEquity',
  'totalAssets',
]);

export function emptySnapshot(): Snapshot {
  return Object.fromEntries(SNAPSHOT_KEYS.map((k) => [k, null])) as Snapshot;
}

/** Бүтэн жилийн тайлан + жилийн эцсийн ханшаар тухайн оны үзүүлэлт */
export function fySnapshot(
  fy: FinancialPeriod,
  prevFy: FinancialPeriod | null,
  price: number | null,
): Snapshot {
  const shares = fy.sharesOutstanding;
  const eps = safeDiv(fy.netIncome, shares);
  const bvps = safeDiv(fy.totalEquity, shares);
  const prevEps = prevFy ? safeDiv(prevFy.netIncome, prevFy.sharesOutstanding) : null;
  const equityOk = fy.totalEquity !== null && fy.totalEquity > 0;
  return {
    marketCap: price !== null && shares !== null ? price * shares : null,
    netIncome: fy.netIncome,
    pe: price !== null && eps !== null && eps > 0 ? price / eps : null,
    pb: price !== null && bvps !== null && bvps > 0 ? price / bvps : null,
    roe: equityOk ? safeDiv(fy.netIncome, fy.totalEquity) : null,
    dividendYield: price && fy.dps !== null ? fy.dps / price : null,
    epsGrowth: eps !== null && prevEps !== null && prevEps > 0 ? eps / prevEps - 1 : null,
    netMargin: safeDiv(fy.netIncome, fy.revenue),
    debtToEquity: equityOk ? safeDiv(fy.totalDebt, fy.totalEquity) : null,
    totalEquity: fy.totalEquity,
    totalAssets: fy.totalAssets,
    npl: fy.npl ?? null,
  };
}

/** Сонгосон компаниудын нэгтгэл: үнэлгээ, ашиг = нийлбэр; P/E, ROE = медиан */
export function aggregate(snaps: readonly Snapshot[]) {
  const sum = (k: SnapshotKey) => {
    const xs = snaps.map((s) => s[k]).filter((v): v is number => v !== null);
    return xs.length ? xs.reduce((a, v) => a + v, 0) : null;
  };
  return {
    marketCap: sum('marketCap'),
    netIncome: sum('netIncome'),
    pe: median(snaps.map((s) => s.pe)),
    roe: median(snaps.map((s) => s.roe)),
  };
}

/**
 * Суурь утга. prev = өмнөх үе (жагсаалтын өмнөх элемент); avg5 = FY үеүүдийн дундаж
 * (өгөгдөлтэй үеүдээр). `periods` нь цаг хугацааны дарааллаар.
 */
export function baseValue(
  series: ReadonlyArray<number | null>,
  periodIndex: number,
  mode: BaseMode,
  fyCount = 5,
): number | null {
  if (mode === 'prev') return periodIndex > 0 ? (series[periodIndex - 1] ?? null) : null;
  const xs = series.slice(0, fyCount).filter((v): v is number => v !== null);
  return xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null;
}

/** Өөрчлөлт: хувь (cur/base − 1) эсвэл пункт (cur − base) */
export function changeVs(cur: number | null, base: number | null, points: boolean): number | null {
  if (cur === null || base === null) return null;
  if (points) return cur - base;
  if (base === 0) return null;
  return cur / Math.abs(base) - (base < 0 ? -1 : 1);
}

/** Эхний эерэг утгаас сүүлийн утга хүртэлх жилийн дундаж өсөлт */
export function seriesCagr(series: ReadonlyArray<number | null>): number | null {
  const pts = series
    .map((v, i) => [v, i] as const)
    .filter((x): x is readonly [number, number] => x[0] !== null);
  const first = pts.find(([v]) => v > 0);
  const last = pts.at(-1);
  if (!first || !last || last[1] <= first[1] || last[0] <= 0) return null;
  return (last[0] / first[0]) ** (1 / (last[1] - first[1])) - 1;
}

export interface CompanySeries {
  ticker: string;
  /** periods-ийн дарааллаар (FY2021..FY2025, now) */
  snapshots: Snapshot[];
}

export interface Insight {
  tag: string;
  ticker: string;
  head: string;
  body: string;
}

const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

/**
 * "Одоо vs 5 жилийн дундаж" дүгнэлтүүд. nowIndex = "now" үеийн индекс.
 * Тус бүрт тохирох компани олдохгүй бол тухайн дүгнэлтийг алгасна.
 */
export function buildInsights(companies: readonly CompanySeries[], nowIndex: number): Insight[] {
  const out: Insight[] = [];
  const col = (c: CompanySeries, k: SnapshotKey) => c.snapshots.map((s) => s[k]);

  // Үнэлгээ: өөрийн 5 жилийн дундаж P/E-ээс хамгийн их хямдарсан
  const pe = companies
    .map((c) => {
      const now = c.snapshots[nowIndex]?.pe ?? null;
      const avg = baseValue(col(c, 'pe'), nowIndex, 'avg5');
      return { c, now, avg, d: now !== null && avg ? now / avg - 1 : null };
    })
    .filter((x) => x.d !== null)
    .sort((a, b) => a.d! - b.d!)[0];
  if (pe && pe.d! < 0) {
    out.push({
      tag: 'Үнэлгээ',
      ticker: pe.c.ticker,
      head: `${pe.c.ticker} · P/E ${pe.now!.toFixed(1)}x`,
      body: `5 жилийн дундаж ${pe.avg!.toFixed(1)}x-аас ${Math.round(-pe.d! * 100)}% доогуур: түүхэн дунджаасаа хямд арилжаалагдаж байна.`,
    });
  }

  // Ашигт ажиллагаа: ROE хамгийн их сайжирсан
  const roe = companies
    .map((c) => {
      const now = c.snapshots[nowIndex]?.roe ?? null;
      const avg = baseValue(col(c, 'roe'), nowIndex, 'avg5');
      return { c, now, d: changeVs(now, avg, true) };
    })
    .filter((x) => x.d !== null)
    .sort((a, b) => b.d! - a.d!)[0];
  if (roe) {
    out.push({
      tag: 'Ашигт ажиллагаа',
      ticker: roe.c.ticker,
      head: `${roe.c.ticker} · ROE ${pct(roe.now!)}`,
      body: `5 жилийн дунджаас ${roe.d! >= 0 ? '+' : '−'}${Math.abs(roe.d! * 100).toFixed(1)} п.п.: сонгосон компаниудаас хамгийн их ${roe.d! >= 0 ? 'сайжирсан' : 'бага муудсан'}.`,
    });
  }

  // Ногдол ашиг: өгөөж хамгийн өндөр
  const dy = companies
    .map((c) => ({
      c,
      now: c.snapshots[nowIndex]?.dividendYield ?? null,
      avg: baseValue(col(c, 'dividendYield'), nowIndex, 'avg5'),
    }))
    .filter((x) => x.now !== null && x.now > 0)
    .sort((a, b) => b.now! - a.now!)[0];
  if (dy) {
    out.push({
      tag: 'Ногдол ашиг',
      ticker: dy.c.ticker,
      head: `${dy.c.ticker} · өгөөж ${pct(dy.now!)}`,
      body: `Сонгосон дотроо хамгийн өндөр.${dy.avg !== null ? ` 5 жилийн дундаж ${pct(dy.avg)}.` : ''}`,
    });
  }

  // Өсөлт: FY үеүдийн цэвэр ашгийн CAGR хамгийн өндөр
  const growth = companies
    .map((c) => ({ c, g: seriesCagr(col(c, 'netIncome').slice(0, nowIndex)) }))
    .filter((x) => x.g !== null)
    .sort((a, b) => b.g! - a.g!)[0];
  if (growth) {
    out.push({
      tag: 'Өсөлт',
      ticker: growth.c.ticker,
      head: `${growth.c.ticker} · ашгийн CAGR ${pct(growth.g!)}`,
      body: 'Цэвэр ашиг жилд дунджаар ийм хурдтай өссөн: сонгосноос хамгийн өндөр.',
    });
  }
  return out;
}

export type Verdict = 'improved' | 'mixed' | 'worse' | 'n/a';

/** Үзүүлэлтүүдийн өөрчлөлтийн чиглэлээр нийт дүгнэлт */
export function verdictOf(
  changes: ReadonlyArray<{ change: number | null; higherIsBetter: boolean | null }>,
): Verdict {
  let good = 0;
  let bad = 0;
  for (const { change, higherIsBetter } of changes) {
    if (change === null || higherIsBetter === null || Math.abs(change) < 1e-9) continue;
    if (change > 0 === higherIsBetter) good++;
    else bad++;
  }
  if (good + bad === 0) return 'n/a';
  if (good >= bad * 2) return 'improved';
  if (bad >= good * 2) return 'worse';
  return 'mixed';
}
