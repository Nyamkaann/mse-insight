/**
 * Ногдол ашгийн тооцоолол: pure функцууд. Томьёо /methodology хуудсанд тайлбартай.
 * Тайлант үе: "FY2025" (бүтэн жил) эсвэл "2026H1"/"2026H2" (хагас жил).
 */
import type { Dividend } from '../data/schemas';

export interface DividendLike {
  ticker: string | null;
  period: string | null;
  dps: number;
  totalAmount: number | null;
  announcedAt: string;
}

/** Тайлант (санхүүгийн) жил. Үе тодорхойгүй бол зарласан оноос өмнөх жил гэж таамаглана */
export function fiscalYear(d: Pick<DividendLike, 'period' | 'announcedAt'>): number {
  const m = /^(?:FY)?(\d{4})/.exec(d.period ?? '');
  if (m) return Number(m[1]);
  return Number(d.announcedAt.slice(0, 4)) - 1;
}

export function isInterim(period: string | null): boolean {
  return /H[12]$/.test(period ?? '');
}

/**
 * Давхардал ба засварыг цэгцэлнэ:
 * 1) Нэг компани, нэг үе, ижил DPS-тэй мэдээ (Монгол/Англи, дахин нийтлэл) → эхнийх нь.
 * 2) Нэг компани, нэг тодорхой үед өөр DPS-тэй хэд хэдэн шийдвэр → хамгийн сүүлийнх нь
 *    (жишээ: ТУЗ-ийн санал 357₮ → хувьцаа эзэмшигчдийн хурал 535₮). "Нэмж" (additional) мэдээг хасахгүй.
 */
export function dedupeDividends<T extends DividendLike & { additional?: boolean }>(
  list: readonly T[],
): T[] {
  const sorted = [...list].sort((a, b) => a.announcedAt.localeCompare(b.announcedAt));
  const seen = new Map<string, T>();
  for (const d of sorted) {
    const key = `${d.ticker ?? '?'}|${d.period ?? d.announcedAt.slice(0, 7)}|${d.dps}|${d.additional ? 'add' : ''}`;
    if (!seen.has(key)) seen.set(key, d);
  }
  const latestByPeriod = new Map<string, T>();
  const out: T[] = [];
  for (const d of seen.values()) {
    if (d.ticker && d.period && !d.additional) latestByPeriod.set(`${d.ticker}|${d.period}`, d);
    else out.push(d);
  }
  return [...out, ...latestByPeriod.values()].sort((a, b) =>
    a.announcedAt.localeCompare(b.announcedAt),
  );
}

/** Тайлант жил бүрийн нийт DPS (бүтэн жил + хагас жилүүд) */
export function annualDps(list: readonly DividendLike[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const d of dedupeDividends(list)) {
    const y = fiscalYear(d);
    out.set(y, Math.round(((out.get(y) ?? 0) + d.dps) * 100) / 100);
  }
  return new Map([...out.entries()].sort(([a], [b]) => a - b));
}

/**
 * Тасралтгүй тараасан жил: хамгийн сүүлийн тараасан жилээс ухраад.
 * Сүүлийн тараалт `asOfYear - 2`-оос хуучин бол (тасарсан) 0.
 */
export function consecutiveYears(years: Iterable<number>, asOfYear: number): number {
  const set = new Set(years);
  if (set.size === 0) return 0;
  const latest = Math.max(...set);
  if (latest < asOfYear - 2) return 0;
  let n = 0;
  for (let y = latest; set.has(y); y--) n++;
  return n;
}

/** DPS-ийн жилийн дундаж өсөлт (CAGR), сүүлийн maxYears жилээр. Хамгийн багадаа 2 цэг, эхний утга > 0 */
export function dpsCagr(annual: ReadonlyMap<number, number>, maxYears = 5): number | null {
  const positive = [...annual.entries()].filter(([, v]) => v > 0);
  const lastYear = positive.at(-1)?.[0];
  if (lastYear === undefined) return null;
  // Сүүлийн maxYears жилийн цонх (жишээ: 2020–2025 = 5 жил)
  const entries = positive.filter(([y]) => y >= lastYear - maxYears);
  if (entries.length < 2) return null;
  const [y0, v0] = entries[0]!;
  const [y1, v1] = entries.at(-1)!;
  const span = y1 - y0;
  if (span <= 0) return null;
  return (v1 / v0) ** (1 / span) - 1;
}

/** Хувьсалын коэффициент (stdev / mean). Payout тогтвортой эсэхийг хэмжинэ */
export function coefficientOfVariation(values: readonly number[]): number | null {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return null;
  const mean = xs.reduce((s, v) => s + v, 0) / xs.length;
  if (mean <= 0) return null;
  const variance = xs.reduce((s, v) => s + (v - mean) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(variance) / mean;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface StabilityInput {
  streak: number;
  cagr: number | null;
  /** Payout ratio-ийн хувьсалын коэффициент (бага = тогтвортой) */
  payoutCv: number | null;
}

export interface StabilityScore {
  score: number;
  parts: { streak: number; growth: number | null; payout: number | null };
}

/**
 * Тогтвортой байдлын оноо 0–100:
 *   streak  40% · min(тасралтгүй жил / 5, 1)
 *   growth  30% · CAGR-ийг [−10%, +15%] → [0, 1]
 *   payout  30% · 1 − min(CV, 1)
 * Өгөгдөлгүй хэсгийн жинг бусдад нь тараана.
 */
export function stabilityScore({ streak, cagr, payoutCv }: StabilityInput): StabilityScore {
  const parts = {
    streak: clamp01(streak / 5),
    growth: cagr === null ? null : clamp01((cagr + 0.1) / 0.25),
    payout: payoutCv === null ? null : clamp01(1 - payoutCv),
  };
  const weighted: Array<[number, number]> = [[parts.streak, 0.4]];
  if (parts.growth !== null) weighted.push([parts.growth, 0.3]);
  if (parts.payout !== null) weighted.push([parts.payout, 0.3]);
  const totalW = weighted.reduce((s, [, w]) => s + w, 0);
  const score = (weighted.reduce((s, [v, w]) => s + v * w, 0) / totalW) * 100;
  return { score: Math.round(score), parts };
}

/** Бодит өгөөж ≈ нэрлэсэн өгөөж − инфляци (бутархай) */
export function realYield(nominal: number | null, inflation: number | null): number | null {
  if (nominal === null || inflation === null) return null;
  return nominal - inflation;
}

export interface MarketYearTotal {
  year: number;
  /** Хагас жилийн (урьдчилгаа) ногдол ашгийн нийт дүн ₮ */
  interim: number;
  /** Бүтэн жилийн ногдол ашгийн нийт дүн ₮ */
  final: number;
  companies: number;
  /** totalAmount мэдэгдээгүй мэдээний тоо (нийт дүнд ороогүй) */
  missingTotals: number;
}

/** Зах зээлийн нийт ногдол ашиг тайлант жилээр */
export function marketTotalsByYear(list: readonly DividendLike[]): MarketYearTotal[] {
  const map = new Map<number, MarketYearTotal & { names: Set<string> }>();
  for (const d of dedupeDividends(list)) {
    const y = fiscalYear(d);
    const row = map.get(y) ?? {
      year: y,
      interim: 0,
      final: 0,
      companies: 0,
      missingTotals: 0,
      names: new Set<string>(),
    };
    if (d.totalAmount === null) row.missingTotals++;
    else if (isInterim(d.period)) row.interim += d.totalAmount;
    else row.final += d.totalAmount;
    row.names.add(d.ticker ?? `?${d.announcedAt}`);
    map.set(y, row);
  }
  return [...map.values()]
    .map(({ names, ...r }) => ({ ...r, companies: names.size }))
    .sort((a, b) => a.year - b.year);
}

export type CalendarEventType = 'announced' | 'record' | 'payBy';
export interface CalendarEvent {
  date: string;
  type: CalendarEventType;
  dividend: Dividend;
}

/** Хуанлийн үйл явдлууд (зарласан, бүртгэлийн, олгох эцсийн өдөр), огноогоор эрэмбэлсэн */
export function calendarEvents(list: readonly Dividend[]): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  for (const d of list) {
    out.push({ date: d.announcedAt, type: 'announced', dividend: d });
    if (d.recordDate) out.push({ date: d.recordDate, type: 'record', dividend: d });
    if (d.payBy) out.push({ date: d.payBy, type: 'payBy', dividend: d });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

export type DividendSignalKind =
  'up' | 'down' | 'same' | 'first' | 'new-period' | 'additional' | 'streak' | 'upcoming';
export interface DividendSignal {
  kind: DividendSignalKind;
  label: string;
}

/** Өмнөх оны мөн үе: FY2025 → FY2024, 2026H1 → 2025H1 */
export function comparablePeriod(period: string): string | null {
  const fy = /^FY(\d{4})$/.exec(period);
  if (fy) return `FY${Number(fy[1]) - 1}`;
  const h = /^(\d{4})(H[12])$/.exec(period);
  return h ? `${Number(h[1]) - 1}${h[2]}` : null;
}

/**
 * Нэг зарлалын дохио: өмнөх оны мөн үеийн DPS-ээс өссөн/буурсан, анхны тараалт, нэмэлт,
 * дараалсан жил, ойртож буй бүртгэлийн/олгох өдөр. `history` = тухайн компанийн бүх зарлал.
 */
export function dividendSignals<
  T extends DividendLike & {
    additional?: boolean;
    recordDate?: string | null;
    payBy?: string | null;
  },
>(d: T, history: readonly T[], today: string): DividendSignal[] {
  const out: DividendSignal[] = [];
  const list = dedupeDividends(history.filter((x) => x.ticker === d.ticker));
  const earlier = list.filter((x) => x.announcedAt < d.announcedAt);
  const sumFor = (p: string) => list.filter((x) => x.period === p).reduce((s, x) => s + x.dps, 0);

  if (d.recordDate && d.recordDate >= today) {
    out.push({ kind: 'upcoming', label: `Бүртгэл ${d.recordDate.slice(5)}` });
  } else if (d.payBy && d.payBy >= today) {
    out.push({ kind: 'upcoming', label: `Олголт ${d.payBy.slice(5)} хүртэл` });
  }

  if (d.additional) {
    out.push({ kind: 'additional', label: 'Нэмэлт хуваарилалт' });
  } else if (!earlier.length) {
    out.push({ kind: 'first', label: 'Анхны тараалт' });
  } else if (d.period) {
    const prevP = comparablePeriod(d.period);
    const prev = prevP ? sumFor(prevP) : 0;
    const cur = sumFor(d.period);
    if (prev > 0) {
      const ch = cur / prev - 1;
      if (Math.abs(ch) < 0.005) out.push({ kind: 'same', label: 'Өмнөх оны түвшинд' });
      else
        out.push({
          kind: ch > 0 ? 'up' : 'down',
          label: `${ch > 0 ? '+' : '−'}${Math.abs(ch * 100).toFixed(0)}% өмнөх оноос`,
        });
    } else {
      out.push({
        kind: 'new-period',
        label: isInterim(d.period) ? 'Анх удаа хагас жилээр' : 'Дахин тарааж эхэлсэн',
      });
    }
  }

  const years = annualDps(list.filter((x) => x.announcedAt <= d.announcedAt)).keys();
  const streak = consecutiveYears(years, fiscalYear(d));
  if (streak >= 3) out.push({ kind: 'streak', label: `${streak} жил дараалан` });
  return out;
}
