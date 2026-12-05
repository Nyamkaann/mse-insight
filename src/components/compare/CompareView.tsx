import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { StockMetricsRow } from '@/lib/data/schemas';
import { bestIndices, normalizeTo100 } from '@/lib/core/metrics';
import { formatMetric, METRIC_BY_KEY, type MetricKey } from '@/lib/metric-defs';
import CompareChart, { type CompareSeries } from '@/components/charts/CompareChart';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { SERIES_COLORS } from '@/components/charts/chart-theme';

const MAX = 5;
const ROWS: MetricKey[] = [
  'price',
  'marketCap',
  'pe',
  'pb',
  'eps',
  'epsGrowth',
  'roe',
  'roa',
  'netMargin',
  'debtToEquity',
  'dividendYield',
  'payoutRatio',
  'avgValue30',
  'tradedDaysPct90',
  'return6m',
  'return12m',
];
type Range = '1y' | '3y' | '5y';
const RANGES = [
  { value: '1y', label: '1ж' },
  { value: '3y', label: '3ж' },
  { value: '5y', label: '5ж' },
] as const;
const YEARS: Record<Range, number> = { '1y': 1, '3y': 3, '5y': 5 };

function readTickers(search: string, valid: Set<string>): string[] {
  const t = new URLSearchParams(search).get('t') ?? '';
  return [
    ...new Set(
      t
        .toUpperCase()
        .split(',')
        .map((x) => x.trim())
        .filter((x) => valid.has(x)),
    ),
  ].slice(0, MAX);
}

let initialSearch: string | null = null;
const getInitialSearch = () => (initialSearch ??= window.location.search);
const noopSubscribe = () => () => {};

/** Server дээр анхдагч (үнэлгээгээр топ 3) хувьцаагаар render хийж, browser дээр ?t=-ээр дахин mount хийнэ */
export default function CompareView(props: { rows: StockMetricsRow[]; basePath: string }) {
  const search = useSyncExternalStore(noopSubscribe, getInitialSearch, () => '');
  return <CompareViewInner key={search} search={search} {...props} />;
}

function CompareViewInner({
  search,
  rows,
  basePath,
}: {
  search: string;
  rows: StockMetricsRow[];
  basePath: string;
}) {
  const byTicker = useMemo(() => new Map(rows.map((r) => [r.ticker, r])), [rows]);
  const [tickers, setTickers] = useState<string[]>(() => {
    const t = readTickers(search, new Set(byTicker.keys()));
    return t.length ? t : rows.slice(0, 3).map((r) => r.ticker);
  });
  const [range, setRange] = useState<Range>('1y');
  const [weekly, setWeekly] = useState<Record<string, Array<{ d: string; value: number }>>>({});
  const [adding, setAdding] = useState('');

  useEffect(() => {
    if (
      search ||
      tickers.join(',') !==
        rows
          .slice(0, 3)
          .map((r) => r.ticker)
          .join(',')
    ) {
      window.history.replaceState(null, '', `${window.location.pathname}?t=${tickers.join(',')}`);
    }
    const missing = tickers.filter((t) => !weekly[t]);
    if (!missing.length) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async (t) => {
        const res = await fetch(`${basePath}/data/weekly/${t}.json`);
        return [
          t,
          res.ok ? ((await res.json()) as Array<{ d: string; value: number }>) : [],
        ] as const;
      }),
    ).then((entries) => {
      if (!cancelled) setWeekly((w) => ({ ...w, ...Object.fromEntries(entries) }));
    });
    return () => {
      cancelled = true;
    };
  }, [tickers, weekly, basePath, rows, search]);

  const series: CompareSeries[] = useMemo(() => {
    const loaded = tickers.map((t) => ({ t, pts: weekly[t] ?? [] })).filter((x) => x.pts.length);
    if (!loaded.length) return [];
    const lastDate = loaded
      .map((x) => x.pts.at(-1)!.d)
      .sort()
      .at(-1)!;
    const from = new Date(`${lastDate}T00:00:00Z`);
    from.setUTCFullYear(from.getUTCFullYear() - YEARS[range]);
    // Шударга харьцуулахын тулд бүх цувааны эхлэлийг хамгийн сүүлд эхэлсэн цуваатай тааруулна
    const start = [from.toISOString().slice(0, 10), ...loaded.map((x) => x.pts[0]!.d)]
      .sort()
      .at(-1)!;
    return loaded.map(({ t, pts }) => ({
      ticker: t,
      points: normalizeTo100(pts.filter((p) => p.d >= start)),
    }));
  }, [tickers, weekly, range]);

  const selectedRows = tickers.map((t) => byTicker.get(t)!).filter(Boolean);
  const available = rows.filter((r) => !tickers.includes(r.ticker));

  function add(t: string) {
    if (t && byTicker.has(t) && !tickers.includes(t) && tickers.length < MAX)
      setTickers([...tickers, t]);
    setAdding('');
  }

  return (
    <div className="space-y-6">
      <div className="glass flex flex-wrap items-center gap-2 rounded-2xl p-4">
        <span className="lbl mr-1">Харьцуулж буй</span>
        {tickers.map((t, i) => (
          <span
            key={t}
            className="inline-flex items-center gap-1.5 rounded-full border border-border py-1 pr-1 pl-3 text-sm font-medium"
          >
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }}
            />
            {t}
            <button
              type="button"
              onClick={() => setTickers(tickers.filter((x) => x !== t))}
              disabled={tickers.length <= 2}
              aria-label={`${t}-г хасах`}
              className="grid size-6 place-items-center rounded-full text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-30"
            >
              ×
            </button>
          </span>
        ))}
        {tickers.length < MAX && (
          <label className="ml-auto flex items-center gap-2">
            <span className="sr-only">Хувьцаа нэмэх</span>
            <select
              value={adding}
              onChange={(e) => add(e.target.value)}
              className="glass-flat rounded-xl px-3 py-1.5 text-sm"
            >
              <option value="">+ Хувьцаа нэмэх</option>
              {available.map((r) => (
                <option key={r.ticker} value={r.ticker}>
                  {r.ticker} · {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <section className="glass rounded-2xl p-4 sm:p-5" aria-labelledby="cmp-chart">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="cmp-chart" className="text-base font-semibold">
            Ханшийн харьцуулалт{' '}
            <span className="text-sm font-normal text-fg-muted">(эхлэл = 100)</span>
          </h2>
          <SegmentedControl
            label="Хугацаа"
            options={RANGES}
            value={range}
            onChange={setRange}
            size="sm"
          />
        </div>
        {series.length ? (
          <CompareChart series={series} />
        ) : (
          <div className="skeleton h-72 sm:h-80" />
        )}
      </section>

      <section className="glass overflow-x-auto rounded-2xl" aria-labelledby="cmp-table">
        <h2 id="cmp-table" className="px-5 pt-4 text-base font-semibold">
          Үзүүлэлтүүд
        </h2>
        <table className="mt-2 w-full min-w-[640px] table-fixed text-sm">
          <thead>
            <tr className="border-b border-border">
              <th
                scope="col"
                className="w-56 px-5 py-2.5 text-left text-xs font-semibold text-fg-muted"
              >
                Үзүүлэлт
              </th>
              {selectedRows.map((r) => (
                <th key={r.ticker} scope="col" className="px-4 py-2.5 text-right">
                  <a
                    href={`${basePath}/stocks/${r.ticker}`}
                    className="font-semibold hover:text-accent"
                  >
                    {r.ticker}
                  </a>
                  <span className="block truncate text-xs font-normal text-fg-muted">
                    {r.sector ?? ''}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((k) => {
              const def = METRIC_BY_KEY[k];
              const values = selectedRows.map((r) =>
                k === 'pe' && r.negativeEarnings ? null : r[k],
              );
              const best =
                def.higherIsBetter === null ? [] : bestIndices(values, def.higherIsBetter);
              return (
                <tr key={k} className="border-b border-border last:border-0">
                  <th
                    scope="row"
                    className="px-5 py-2.5 text-left font-normal text-fg-muted"
                    title={def.formula}
                  >
                    {def.label}
                  </th>
                  {selectedRows.map((r, i) => {
                    const isBest = best.includes(i);
                    return (
                      <td
                        key={r.ticker}
                        className={`num px-4 py-2.5 text-right ${isBest ? 'font-semibold text-accent' : ''}`}
                      >
                        {isBest && <span className="sr-only">Хамгийн сайн: </span>}
                        {k === 'pe' && r.negativeEarnings ? (
                          <span className="text-fg-muted">алдагдал</span>
                        ) : (
                          formatMetric(r[k], def.format)
                        )}
                        {isBest && (
                          <span aria-hidden="true" className="ml-1 text-[0.7em]">
                            ★
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="px-5 py-3 text-xs text-fg-muted">
          ★ Хамгийн сайн утга (үзүүлэлтийн чиглэлээр). Чиглэлгүй үзүүлэлт (ханш, үнэлгээ,
          payout)-ийг тодруулаагүй.
        </p>
      </section>
    </div>
  );
}
