import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ADDITIVE_KEYS,
  aggregate,
  baseValue,
  buildInsights,
  changeVs,
  POINT_CHANGE_KEYS,
  verdictOf,
  type BaseMode,
  type SnapshotKey,
  type Verdict,
} from '@/lib/core/compare';
import type { CompareCompany, CompareDataset } from '@/lib/compare-data';
import { abbreviate, formatNumber, MINUS } from '@/lib/format';
import MultiLineChart from '@/components/charts/svg/MultiLineChart';
import BarChart from '@/components/charts/svg/BarChart';
import DonutChart from '@/components/charts/svg/DonutChart';
import CompareChart from '@/components/charts/CompareChart';
import { normalizeTo100 } from '@/lib/core/metrics';

const MAX = 5;
const SERIES = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
];

interface MetricSpec {
  label: string;
  higherIsBetter: boolean | null;
  fmt: (v: number) => string;
  axis: (v: number) => string;
}
const pctFmt =
  (d = 1) =>
  (v: number) =>
    `${v < 0 ? MINUS : ''}${Math.abs(v * 100).toFixed(d)}%`;
const money = (v: number) => `${abbreviate(v)} ₮`;
const mult = (v: number) => `${formatNumber(v, { min: 1, max: 1 })}x`;
const METRIC: Record<SnapshotKey, MetricSpec> = {
  marketCap: { label: 'Үнэлгээ', higherIsBetter: null, fmt: money, axis: (v) => abbreviate(v, 0) },
  netIncome: {
    label: 'Цэвэр ашиг',
    higherIsBetter: true,
    fmt: money,
    axis: (v) => abbreviate(v, 0),
  },
  pe: { label: 'P/E', higherIsBetter: false, fmt: mult, axis: mult },
  pb: { label: 'P/B', higherIsBetter: false, fmt: mult, axis: mult },
  roe: { label: 'ROE', higherIsBetter: true, fmt: pctFmt(1), axis: pctFmt(1) },
  dividendYield: { label: 'НА өгөөж', higherIsBetter: true, fmt: pctFmt(1), axis: pctFmt(1) },
  epsGrowth: { label: 'Ашгийн өсөлт', higherIsBetter: true, fmt: pctFmt(1), axis: pctFmt(0) },
  netMargin: { label: 'Маржин', higherIsBetter: true, fmt: pctFmt(1), axis: pctFmt(0) },
  debtToEquity: { label: 'Өр/Өөрийн хөрөнгө', higherIsBetter: false, fmt: mult, axis: mult },
};
const CHART_METRICS: SnapshotKey[] = ['marketCap', 'netIncome', 'pe', 'pb', 'roe', 'dividendYield'];
const TABLE_METRICS: SnapshotKey[] = [
  'marketCap',
  'netIncome',
  'pe',
  'pb',
  'roe',
  'dividendYield',
  'epsGrowth',
  'netMargin',
  'debtToEquity',
];
const DEFAULT_COLS: SnapshotKey[] = ['netIncome', 'pe', 'pb', 'roe', 'dividendYield'];
type View = 'line' | 'bar' | 'pie' | 'price';

interface State {
  tickers: string[];
  period: number;
  base: BaseMode;
  metric: SnapshotKey;
  view: View;
  cols: SnapshotKey[];
  sector: string;
}

function readState(search: string, data: CompareDataset): State {
  const p = new URLSearchParams(search);
  const valid = new Set(data.companies.map((c) => c.ticker));
  const t = (p.get('t') ?? '')
    .toUpperCase()
    .split(',')
    .filter((x) => valid.has(x));
  const pi = data.periods.indexOf(p.get('p') === 'now' ? 'Одоо' : (p.get('p') ?? ''));
  const m = p.get('m') as SnapshotKey | null;
  const cols = (p.get('c') ?? '')
    .split(',')
    .filter((c): c is SnapshotKey => (TABLE_METRICS as string[]).includes(c));
  return {
    tickers: [...new Set(t)].slice(0, MAX).length
      ? [...new Set(t)].slice(0, MAX)
      : data.companies.slice(0, MAX).map((c) => c.ticker),
    period: pi >= 0 ? pi : data.periods.length - 1,
    base: p.get('b') === 'prev' ? 'prev' : 'avg5',
    metric: m && CHART_METRICS.includes(m) ? m : 'roe',
    view: (['line', 'bar', 'pie', 'price'] as const).find((v) => v === p.get('v')) ?? 'line',
    cols: cols.length ? cols : DEFAULT_COLS,
    sector: p.get('s') ?? 'Бүгд',
  };
}

function writeState(s: State, data: CompareDataset) {
  const p = new URLSearchParams();
  p.set('t', s.tickers.join(','));
  const label = data.periods[s.period]!;
  if (s.period !== data.periods.length - 1) p.set('p', label);
  if (s.base !== 'avg5') p.set('b', s.base);
  if (s.metric !== 'roe') p.set('m', s.metric);
  if (s.view !== 'line') p.set('v', s.view);
  if (s.cols.join(',') !== DEFAULT_COLS.join(',')) p.set('c', s.cols.join(','));
  if (s.sector !== 'Бүгд') p.set('s', s.sector);
  window.history.replaceState(null, '', `${window.location.pathname}?${p.toString()}`);
}

let initialSearch: string | null = null;
const getInitialSearch = () => (initialSearch ??= window.location.search);
const noop = () => () => {};

export default function CompareDashboard({
  data,
  basePath,
}: {
  data: CompareDataset;
  basePath: string;
}) {
  const search = useSyncExternalStore(noop, getInitialSearch, () => '');
  return (
    <Dashboard key={search} initial={readState(search, data)} data={data} basePath={basePath} />
  );
}

/** Өөрчлөлтийн шошго: ▲/▼ нь утгын чиглэл, өнгө нь сайн/муу */
function Delta({
  value,
  points,
  higherIsBetter,
  suffix,
}: {
  value: number | null;
  points: boolean;
  higherIsBetter: boolean | null;
  suffix?: string;
}) {
  if (value === null || !Number.isFinite(value)) return <span className="text-fg-muted">—</span>;
  const up = value > 0;
  const good = higherIsBetter === null ? null : up === higherIsBetter;
  const color =
    Math.abs(value) < 1e-9
      ? 'text-fg-muted'
      : good === null
        ? 'text-fg-muted'
        : good
          ? 'text-accent'
          : 'text-warn';
  const body = points
    ? `${Math.abs(value * 100).toFixed(1)} п.п.`
    : `${Math.abs(value * 100).toFixed(0)}%`;
  return (
    <span className={`num font-semibold ${color}`}>
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      <span className="sr-only">{up ? 'өссөн' : 'буурсан'}</span> {body}
      {suffix && <span className="font-medium"> · {suffix}</span>}
    </span>
  );
}

const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  improved: { label: 'Сайжирсан', cls: 'bg-accent-soft text-accent' },
  mixed: { label: 'Холимог', cls: 'bg-surface-strong text-fg-muted' },
  worse: { label: 'Муудсан', cls: 'bg-warn-soft text-warn' },
  'n/a': { label: '—', cls: 'text-fg-muted' },
};

function Spark({ values, color }: { values: Array<number | null>; color: string }) {
  const pts = values
    .map((v, i) => [i, v] as const)
    .filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return <span className="text-fg-muted">—</span>;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const d = pts
    .map(
      ([i, v], k) =>
        `${k ? 'L' : 'M'}${(i / (values.length - 1)) * 76 + 2},${22 - ((v - lo) / (hi - lo || 1)) * 18}`,
    )
    .join(' ');
  return (
    <svg width="80" height="26" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/** Эхлэх цэг = 100 болгосон 1 жилийн ханшийн харьцуулалт (бүх цувааг нэг өдрөөс эхлүүлнэ) */
function PriceIndex({
  tickers,
  weekly,
}: {
  tickers: string[];
  weekly: Record<string, Array<{ d: string; value: number }>>;
}) {
  const loaded = tickers.map((t) => ({ t, pts: weekly[t] ?? [] })).filter((x) => x.pts.length);
  if (loaded.length < tickers.length || !loaded.length)
    return <div className="skeleton h-72 sm:h-80" />;
  const last = loaded
    .map((x) => x.pts.at(-1)!.d)
    .sort()
    .at(-1)!;
  const from = new Date(`${last}T00:00:00Z`);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  const start = [from.toISOString().slice(0, 10), ...loaded.map((x) => x.pts[0]!.d)].sort().at(-1)!;
  return (
    <div>
      <CompareChart
        series={loaded.map(({ t, pts }) => ({
          ticker: t,
          points: normalizeTo100(pts.filter((p) => p.d >= start)),
        }))}
      />
      <p className="mt-2 text-xs text-fg-muted">
        Сүүлийн 1 жил, долоо хоногийн хаалт. Эхлэх цэг = 100.
      </p>
    </div>
  );
}

function Dashboard({
  initial,
  data,
  basePath,
}: {
  initial: State;
  data: CompareDataset;
  basePath: string;
}) {
  const [s, setS] = useState<State>(initial);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: 'ticker' | SnapshotKey; desc: boolean }>({
    key: 'ticker',
    desc: false,
  });
  const [weekly, setWeekly] = useState<Record<string, Array<{ d: string; value: number }>>>({});
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((x) => ({ ...x, [k]: v }));
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    writeState(s, data);
  }, [s, data]);

  // "Ханш = 100" харагдацад долоо хоногийн хаалтыг хэрэгтэй үед нь татна
  useEffect(() => {
    if (s.view !== 'price') return;
    const missing = s.tickers.filter((t) => !weekly[t]);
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
  }, [s.view, s.tickers, weekly, basePath]);

  const byTicker = useMemo(() => new Map(data.companies.map((c) => [c.ticker, c])), [data]);
  const selected = s.tickers.map((t) => byTicker.get(t)).filter((c): c is CompareCompany => !!c);
  const colorOf = (t: string) => SERIES[s.tickers.indexOf(t) % SERIES.length]!;
  const sectors = [
    'Бүгд',
    ...[...new Set(data.companies.map((c) => c.sector))].sort((a, b) => a.localeCompare(b, 'mn')),
  ];
  const nowIndex = data.periods.length - 1;
  const periodLabel = data.periods[s.period]!;
  const baseLabel = s.base === 'prev' ? 'Өмнөх үе' : '5 жилийн дундаж';

  const toggle = (t: string) =>
    set(
      'tickers',
      s.tickers.includes(t)
        ? s.tickers.filter((x) => x !== t)
        : s.tickers.length < MAX
          ? [...s.tickers, t]
          : s.tickers,
    );

  // KPI: нэгтгэлийн цуваа үе бүрээр
  const agg = data.periods.map((_, i) => aggregate(selected.map((c) => c.snapshots[i]!)));
  const kpis = [
    {
      key: 'marketCap' as const,
      label: 'Үнэлгээ, тэрбум ₮',
      fmt: (v: number) => formatNumber(v / 1e9, { max: 0 }),
      points: false,
      hib: null,
    },
    {
      key: 'netIncome' as const,
      label: 'Цэвэр ашиг, тэрбум ₮',
      fmt: (v: number) => formatNumber(v / 1e9, { max: 0 }),
      points: false,
      hib: true,
    },
    { key: 'pe' as const, label: 'Медиан P/E', fmt: mult, points: false, hib: false },
    { key: 'roe' as const, label: 'Медиан ROE', fmt: pctFmt(1), points: true, hib: true },
  ].map((k) => {
    const series = agg.map((a) => a[k.key]);
    const cur = series[s.period] ?? null;
    return { ...k, cur, change: changeVs(cur, baseValue(series, s.period, s.base), k.points) };
  });

  const spec = METRIC[s.metric];
  const pieAllowed = ADDITIVE_KEYS.has(s.metric);
  const view: View = s.view === 'pie' && !pieAllowed ? 'line' : s.view;
  const insights = buildInsights(selected, nowIndex);

  const companiesList = [...data.companies]
    .sort((a, b) => Number(s.tickers.includes(b.ticker)) - Number(s.tickers.includes(a.ticker)))
    .filter(
      (c) =>
        (s.sector === 'Бүгд' || c.sector === s.sector) &&
        (!q ||
          c.ticker.toLowerCase().includes(q.toLowerCase()) ||
          c.name.toLowerCase().includes(q.toLowerCase())),
    );

  const rows = [...selected].sort((a, b) => {
    if (sort.key === 'ticker') return (sort.desc ? -1 : 1) * a.ticker.localeCompare(b.ticker);
    const x = a.snapshots[s.period]![sort.key];
    const y = b.snapshots[s.period]![sort.key];
    if (x === null) return 1;
    if (y === null) return -1;
    return (sort.desc ? -1 : 1) * (x - y);
  });
  const sortBtn = (key: 'ticker' | SnapshotKey, label: string) => {
    const active = sort.key === key;
    return (
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-fg"
        onClick={() => setSort({ key, desc: active ? !sort.desc : key !== 'ticker' })}
      >
        {label}
        <span aria-hidden="true">{active ? (sort.desc ? '↓' : '↑') : '↕'}</span>
      </button>
    );
  };

  const chip = (on: boolean) =>
    `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${on ? 'bg-accent text-accent-fg shadow-sm' : 'bg-surface-strong text-fg hover:bg-surface-hover'}`;
  const seg = (on: boolean) =>
    `rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${on ? 'bg-surface-solid text-accent shadow-sm' : 'text-fg-muted hover:text-fg'}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 lg:pl-[324px]">
        <h1 className="mr-2 text-3xl font-bold tracking-tight">Харьцуулалт</h1>
        {s.tickers.map((t) => (
          <span
            key={t}
            className="glass-flat inline-flex items-center gap-2 rounded-full py-1.5 pr-2 pl-4 text-sm font-bold"
          >
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: colorOf(t) }}
            />
            {t}
            <button
              type="button"
              onClick={() => toggle(t)}
              aria-label={`${t}-г хасах`}
              className="grid size-6 place-items-center rounded-full text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              ×
            </button>
          </span>
        ))}
        {s.tickers.length > 0 && (
          <button
            type="button"
            onClick={() => set('tickers', [])}
            className="text-sm font-semibold text-accent hover:underline"
          >
            Цэвэрлэх
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* ---------- Sidebar ---------- */}
        <aside
          className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:self-start"
          aria-label="Шүүлтүүр"
        >
          <section className="glass space-y-5 rounded-3xl p-5">
            <div>
              <h2 className="lbl mb-3">Салбар</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Салбар">
                {sectors.map((x) => (
                  <button
                    key={x}
                    type="button"
                    aria-pressed={s.sector === x}
                    onClick={() => set('sector', x)}
                    className={chip(s.sector === x)}
                  >
                    {x}
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-border pt-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="lbl">Компани</h2>
                <span className="num text-sm font-semibold text-accent" aria-live="polite">
                  {s.tickers.length} / {data.companies.length}
                </span>
              </div>
              <label className="block">
                <span className="sr-only">Компани хайх</span>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  type="search"
                  placeholder="Хайх…"
                  className="glass-flat w-full rounded-xl px-4 py-2.5 text-sm placeholder:text-fg-muted"
                />
              </label>
              <ul className="mt-3 max-h-60 space-y-1 overflow-y-auto pr-1 lg:max-h-[26rem]">
                {companiesList.map((c) => {
                  const on = s.tickers.includes(c.ticker);
                  const disabled = !on && s.tickers.length >= MAX;
                  return (
                    <li key={c.ticker}>
                      <label
                        className={`flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-hover ${disabled ? 'opacity-50' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="size-5 rounded accent-[var(--accent)]"
                          checked={on}
                          disabled={disabled}
                          onChange={() => toggle(c.ticker)}
                        />
                        <span className="w-14 font-bold">{c.ticker}</span>
                        <span className="truncate text-sm text-fg-muted">{c.name}</span>
                      </label>
                    </li>
                  );
                })}
                {companiesList.length === 0 && (
                  <li className="py-4 text-center text-sm text-fg-muted">Олдсонгүй</li>
                )}
              </ul>
              {s.tickers.length >= MAX && (
                <p className="mt-2 text-xs text-fg-muted">
                  Хамгийн ихдээ {MAX} компани харьцуулна.
                </p>
              )}
            </div>
          </section>

          <section className="glass rounded-3xl p-5">
            <h2 className="lbl mb-3">Үзүүлэлт</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Хүснэгтийн үзүүлэлт">
              {TABLE_METRICS.map((k) => {
                const on = s.cols.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set('cols', on ? s.cols.filter((x) => x !== k) : [...s.cols, k])}
                    className={chip(on)}
                  >
                    {METRIC[k].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-fg-muted">
              Fwd P/E, өсөх боломж зэрэг таамаг үзүүлэлтэд эх сурвалж байхгүй тул оруулаагүй.
            </p>
          </section>
        </aside>

        {/* ---------- Main ---------- */}
        <div className="min-w-0 space-y-6">
          <section
            className="glass flex flex-wrap items-center justify-between gap-4 rounded-3xl px-5 py-4"
            aria-label="Үе ба суурь"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="lbl">Тайлант үе</span>
              <div
                role="radiogroup"
                aria-label="Тайлант үе"
                className="flex flex-wrap rounded-full bg-surface-strong p-1"
              >
                {data.periods.map((p, i) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={s.period === i}
                    onClick={() => set('period', i)}
                    className={seg(s.period === i)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="lbl">Харьцуулах суурь</span>
              <div
                role="radiogroup"
                aria-label="Харьцуулах суурь"
                className="flex rounded-full bg-surface-strong p-1"
              >
                {(['prev', 'avg5'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={s.base === b}
                    onClick={() => set('base', b)}
                    className={seg(s.base === b)}
                  >
                    {b === 'prev' ? 'Өмнөх үе' : '5 жилийн дундаж'}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {selected.length === 0 ? (
            <div className="glass rounded-3xl p-10 text-center">
              <p className="font-semibold">Компани сонгоно уу</p>
              <p className="mt-1 text-sm text-fg-muted">
                Зүүн талын жагсаалтаас 5 хүртэлх компани сонгоно.
              </p>
            </div>
          ) : (
            <>
              <section
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
                aria-label="Нэгтгэл"
              >
                {kpis.map((k) => (
                  <div key={k.key} className="glass rounded-3xl p-5">
                    <p className="lbl">{k.label}</p>
                    <p className="num mt-2 text-3xl font-bold tracking-tight">
                      {k.cur === null ? '—' : k.fmt(k.cur)}
                    </p>
                    <p className="mt-1 text-sm">
                      <Delta
                        value={k.change}
                        points={k.points}
                        higherIsBetter={k.hib}
                        suffix={s.period === 0 && s.base === 'prev' ? undefined : baseLabel}
                      />
                    </p>
                  </div>
                ))}
              </section>

              <section className="glass rounded-3xl p-5" aria-label="График">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="radiogroup"
                    aria-label="Графикийн үзүүлэлт"
                    className="flex flex-wrap gap-2"
                  >
                    {CHART_METRICS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={s.metric === k}
                        onClick={() => set('metric', k)}
                        className={chip(s.metric === k)}
                      >
                        {METRIC[k].label}
                      </button>
                    ))}
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Харагдац"
                    className="flex rounded-full bg-surface-strong p-1"
                  >
                    {(
                      [
                        ['line', '↗ 5 жил'],
                        ['bar', '▮ Багана'],
                        ['pie', '◔ Дугуй'],
                        ['price', '≋ Ханш = 100'],
                      ] as const
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={view === v}
                        disabled={v === 'pie' && !pieAllowed}
                        title={
                          v === 'pie' && !pieAllowed
                            ? 'Дугуй харагдац зөвхөн нийлбэрээр утгатай үзүүлэлтэд (Үнэлгээ, Цэвэр ашиг)'
                            : undefined
                        }
                        onClick={() => set('view', v)}
                        className={`${seg(view === v)} disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {view === 'line' && (
                  <MultiLineChart
                    categories={data.periods}
                    highlight="Одоо"
                    format={spec.axis}
                    label={`${spec.label}: ${selected.map((c) => `${c.ticker} ${c.snapshots.at(-1)![s.metric] === null ? '—' : spec.fmt(c.snapshots.at(-1)![s.metric]!)}`).join(', ')}`}
                    series={selected.map((c) => ({
                      id: c.ticker,
                      label: c.ticker,
                      color: colorOf(c.ticker),
                      values: c.snapshots.map((x) => x[s.metric]),
                    }))}
                  />
                )}
                {view === 'bar' && (
                  <BarChart
                    label={`${spec.label}, ${periodLabel}`}
                    format={spec.fmt}
                    items={selected.map((c) => ({
                      id: c.ticker,
                      label: c.ticker,
                      color: colorOf(c.ticker),
                      value: c.snapshots[s.period]![s.metric],
                    }))}
                    reference={
                      data.market[s.period]![s.metric] !== null
                        ? { value: data.market[s.period]![s.metric]!, label: 'Медиан' }
                        : null
                    }
                  />
                )}
                {view === 'price' && <PriceIndex tickers={s.tickers} weekly={weekly} />}
                {view === 'pie' && (
                  <DonutChart
                    title={`${spec.label} · ${periodLabel}`}
                    label={`${spec.label} эзлэх хувь, ${periodLabel}`}
                    format={spec.fmt}
                    items={selected.map((c) => ({
                      id: c.ticker,
                      label: c.ticker,
                      color: colorOf(c.ticker),
                      value: c.snapshots[s.period]![s.metric] ?? 0,
                    }))}
                  />
                )}
              </section>

              {insights.length > 0 && (
                <section className="glass rounded-3xl p-5" aria-labelledby="insights-title">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 id="insights-title" className="text-lg font-bold">
                      Тойм
                    </h2>
                    <span className="lbl">Одоо vs 5 жилийн дундаж</span>
                  </div>
                  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    {insights.map((i) => (
                      <li key={i.tag} className="rounded-2xl bg-surface-strong p-4">
                        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-bold tracking-wide text-accent-strong uppercase">
                          {i.tag}
                        </span>
                        <p className="mt-3 font-bold">
                          <a href={`${basePath}/stocks/${i.ticker}`} className="hover:underline">
                            {i.head}
                          </a>
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-fg-muted">{i.body}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs text-fg-muted">
                    Томьёонд суурилсан автомат дүгнэлт бөгөөд хөрөнгө оруулалтын зөвлөгөө биш.
                  </p>
                </section>
              )}

              <section className="glass overflow-hidden rounded-3xl" aria-labelledby="table-title">
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
                  <h2 id="table-title" className="text-lg font-bold">
                    Үзүүлэлтүүд · {periodLabel === 'Одоо' ? 'Одоо (TTM)' : periodLabel}
                  </h2>
                  <span className="lbl">
                    Доорх тоо: {baseLabel.toLowerCase()}-тай харьцуулсан өөрчлөлт
                  </span>
                </div>
                <div className="relative mt-3 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs text-fg-muted">
                        <th scope="col" className="px-5 py-3 text-left font-semibold">
                          {sortBtn('ticker', 'Компани')}
                        </th>
                        {s.cols.map((k) => (
                          <th key={k} scope="col" className="px-3 py-3 text-right font-semibold">
                            {sortBtn(k, METRIC[k].label)}
                          </th>
                        ))}
                        <th scope="col" className="px-3 py-3 text-center font-semibold">
                          {METRIC[s.metric].label} 5 жил
                        </th>
                        <th scope="col" className="px-5 py-3 text-right font-semibold">
                          Дүгнэлт
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((c) => {
                        const changes = s.cols.map((k) => {
                          const series = c.snapshots.map((x) => x[k]);
                          return {
                            k,
                            change: changeVs(
                              series[s.period] ?? null,
                              baseValue(series, s.period, s.base),
                              POINT_CHANGE_KEYS.has(k),
                            ),
                            higherIsBetter: METRIC[k].higherIsBetter,
                          };
                        });
                        const v = VERDICT[verdictOf(changes)];
                        return (
                          <tr
                            key={c.ticker}
                            className="border-b border-border last:border-0 hover:bg-surface-hover"
                          >
                            <th scope="row" className="px-5 py-3 text-left font-normal">
                              <a
                                href={`${basePath}/stocks/${c.ticker}`}
                                className="flex items-center gap-2 font-bold hover:text-accent"
                              >
                                <span
                                  aria-hidden="true"
                                  className="size-2 rounded-full"
                                  style={{ background: colorOf(c.ticker) }}
                                />
                                {c.ticker}
                              </a>
                              <span className="block text-xs text-fg-muted">{c.sector}</span>
                            </th>
                            {changes.map(({ k, change, higherIsBetter }) => {
                              const val = c.snapshots[s.period]![k];
                              return (
                                <td key={k} className="px-3 py-3 text-right align-top">
                                  <span className="num block font-semibold">
                                    {val === null ? '—' : METRIC[k].fmt(val)}
                                  </span>
                                  <span className="text-xs">
                                    <Delta
                                      value={change}
                                      points={POINT_CHANGE_KEYS.has(k)}
                                      higherIsBetter={higherIsBetter}
                                    />
                                  </span>
                                </td>
                              );
                            })}
                            <td className="px-3 py-3 text-center">
                              <Spark
                                values={c.snapshots.map((x) => x[s.metric])}
                                color={colorOf(c.ticker)}
                              />
                            </td>
                            <td className="px-5 py-3 text-right">
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${v.cls}`}
                              >
                                {v.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-surface-strong">
                        <th scope="row" className="px-5 py-3 text-left font-semibold text-fg-muted">
                          Зах зээлийн медиан
                        </th>
                        {s.cols.map((k) => (
                          <td key={k} className="num px-3 py-3 text-right text-fg-muted">
                            {data.market[s.period]![k] === null
                              ? '—'
                              : METRIC[k].fmt(data.market[s.period]![k]!)}
                          </td>
                        ))}
                        <td />
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="px-5 py-4 text-xs text-fg-muted">
                  2021–2025: жилийн эцсийн ханш, бүтэн жилийн тайлан. Одоо: сүүлийн 12 сар (TTM),
                  ханш {data.asOf ?? '—'}. Дүгнэлт: сонгосон үзүүлэлтүүдийн суурьтай харьцуулсан
                  өөрчлөлтийн чиглэл (▲▼ = утгын чиглэл, цэнхэр = сайжирсан, улбар = муудсан).
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
