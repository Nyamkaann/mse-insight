/**
 * Factor scoring: pure функцууд.
 * Алхам: raw утга → winsorize (5/95%) → салбар дотор percentile (0–100) → factor = бүрэлдэхүүний дундаж.
 * Салбарт хувьцаа цөөн (< minGroupSize) бол зах зээл даяар percentile тооцно.
 * Өгөгдөлгүй бүрэлдэхүүнийг алгасна. Factor бүхэлдээ өгөгдөлгүй бол 0 (болгоомжтой хандана).
 */

export const FACTORS = ['value', 'quality', 'dividend', 'liquidity', 'momentum'] as const;
export type Factor = (typeof FACTORS)[number];
export type FactorWeights = Record<Factor, number>;

export const FACTOR_LABEL: Record<Factor, string> = {
  value: 'Үнэлгээ (Value)',
  quality: 'Чанар (Quality)',
  dividend: 'Ногдол ашиг',
  liquidity: 'Хөрвөх чадвар',
  momentum: 'Моментум',
};

/** Factor бүрийн бүрэлдэхүүн: [талбар, их нь сайн эсэх] */
export const FACTOR_COMPONENTS: Record<
  Factor,
  ReadonlyArray<readonly [keyof ScoringInput, boolean]>
> = {
  value: [
    ['earningsYield', true], // = 1 / P/E; сөрөг ашигтай бол сөрөг → хамгийн доор
    ['bookYield', true], // = 1 / P/B
  ],
  quality: [
    ['roe', true],
    ['debtToEquity', false],
    ['earningsCv', false], // ашгийн хэлбэлзэл (бага нь тогтвортой)
  ],
  dividend: [
    ['dividendYield', true],
    ['dividendStability', true],
  ],
  liquidity: [
    ['avgValue30', true],
    ['tradedDaysPct90', true],
  ],
  momentum: [
    ['return6m', true],
    ['return12m', true],
  ],
};

export interface ScoringInput {
  ticker: string;
  sector: string | null;
  earningsYield: number | null;
  bookYield: number | null;
  roe: number | null;
  debtToEquity: number | null;
  earningsCv: number | null;
  dividendYield: number | null;
  dividendStability: number | null;
  avgValue30: number | null;
  tradedDaysPct90: number | null;
  return6m: number | null;
  return12m: number | null;
}

export interface StockScore {
  ticker: string;
  sector: string | null;
  factors: Record<Factor, number>;
  /** Factor-д өгөгдөл огт байгаагүй эсэх */
  missing: Factor[];
  /** Бүрэлдэхүүн бүрийн percentile (тайлбарт) */
  components: Partial<Record<keyof ScoringInput, number>>;
}

/** p ба 1−p quantile-д тайрна (outlier) */
export function winsorize(values: ReadonlyArray<number | null>, p = 0.05): Array<number | null> {
  const xs = values
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (xs.length < 3) return [...values];
  const q = (f: number) => {
    const pos = (xs.length - 1) * f;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return xs[lo]! + (xs[hi]! - xs[lo]!) * (pos - lo);
  };
  const lo = q(p);
  const hi = q(1 - p);
  return values.map((v) =>
    v === null || !Number.isFinite(v) ? null : Math.min(hi, Math.max(lo, v)),
  );
}

/** Percentile rank 0–100 (ижил утгад дундаж эрэмбэ). higherIsBetter=false бол урвуу */
export function percentileRanks(
  values: ReadonlyArray<number | null>,
  higherIsBetter = true,
): Array<number | null> {
  const xs = values.filter((v): v is number => v !== null);
  const n = xs.length;
  return values.map((v) => {
    if (v === null) return null;
    if (n === 1) return 50;
    let below = 0;
    let equal = 0;
    for (const x of xs) {
      if (x < v) below++;
      else if (x === v) equal++;
    }
    const rank = (below + (equal - 1) / 2) / (n - 1);
    return Math.round((higherIsBetter ? rank : 1 - rank) * 1000) / 10;
  });
}

export function computeScores(
  inputs: readonly ScoringInput[],
  { minGroupSize = 4 } = {},
): StockScore[] {
  // Бүлэг: салбар хангалттай том бол салбар, эс бөгөөс зах зээл
  const sectorCount = new Map<string, number>();
  for (const s of inputs)
    if (s.sector) sectorCount.set(s.sector, (sectorCount.get(s.sector) ?? 0) + 1);
  const groupOf = (s: ScoringInput) =>
    s.sector && (sectorCount.get(s.sector) ?? 0) >= minGroupSize ? s.sector : '__market__';
  const groups = new Map<string, number[]>();
  inputs.forEach((s, i) =>
    (groups.get(groupOf(s)) ?? groups.set(groupOf(s), []).get(groupOf(s))!).push(i),
  );

  const componentPct: Array<Partial<Record<keyof ScoringInput, number>>> = inputs.map(() => ({}));
  const allComponents = new Map<keyof ScoringInput, boolean>();
  for (const f of FACTORS) for (const [k, hib] of FACTOR_COMPONENTS[f]) allComponents.set(k, hib);

  for (const [key, hib] of allComponents) {
    for (const idxs of groups.values()) {
      const raw = idxs.map((i) => inputs[i]![key] as number | null);
      const ranks = percentileRanks(winsorize(raw), hib);
      idxs.forEach((i, j) => {
        const r = ranks[j];
        if (r !== null && r !== undefined) componentPct[i]![key] = r;
      });
    }
  }

  return inputs.map((s, i) => {
    const factors = {} as Record<Factor, number>;
    const missing: Factor[] = [];
    for (const f of FACTORS) {
      const vals = FACTOR_COMPONENTS[f]
        .map(([k]) => componentPct[i]![k])
        .filter((v): v is number => v !== undefined);
      if (vals.length === 0) {
        factors[f] = 0;
        missing.push(f);
      } else factors[f] = Math.round((vals.reduce((a, v) => a + v, 0) / vals.length) * 10) / 10;
    }
    return { ticker: s.ticker, sector: s.sector, factors, missing, components: componentPct[i]! };
  });
}

/** Профайлын жингээр нийлмэл оноо (0–100) */
export function compositeScore(factors: Record<Factor, number>, weights: FactorWeights): number {
  const total = FACTORS.reduce((s, f) => s + weights[f], 0);
  if (total <= 0) return 0;
  return Math.round((FACTORS.reduce((s, f) => s + factors[f] * weights[f], 0) / total) * 10) / 10;
}

/** Хамгийн өндөр оноотой factor-ууд (тайлбар): percentile ≥ threshold */
export function strongFactors(factors: Record<Factor, number>, threshold = 70): Factor[] {
  return FACTORS.filter((f) => factors[f] >= threshold).sort((a, b) => factors[b] - factors[a]);
}
