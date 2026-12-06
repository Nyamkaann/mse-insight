import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import type { StockMetricsRow } from '@/lib/data/schemas';
import {
  DEFAULT_SCREENER_COLUMNS,
  formatMetric,
  METRIC_BY_KEY,
  METRICS,
  metricSourceNote,
  type MetricKey,
} from '@/lib/metric-defs';
import { chipClass, Delta } from '@/components/ui/dash';
import { median } from '@/lib/core/metrics';
import { abbreviate, direction, formatNumber, formatPercent } from '@/lib/format';

interface Props {
  asOf?: string | null;
  rows: StockMetricsRow[];
  sectors: string[];
  basePath: string;
}

interface Filters {
  q: string;
  sectors: string[];
  peMax: string;
  pbMax: string;
  roeMin: string; // %
  dyMin: string; // %
  deMax: string;
  liquidOnly: boolean;
}

const EMPTY: Filters = {
  q: '',
  sectors: [],
  peMax: '',
  pbMax: '',
  roeMin: '',
  dyMin: '',
  deMax: '',
  liquidOnly: false,
};
const MAX_COMPARE = 5;
// TanStack Table v9: feature-үүдийг тодорхой бүртгэнэ (module scope = тогтвортой)
const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel() });
type Features = typeof features;

const MONEY = new Set(['money', 'moneyShort']);
const COLORED: MetricKey[] = ['change1d', 'epsGrowth', 'return6m', 'return12m'];

export function readUrl(search: string): {
  filters: Filters;
  cols: MetricKey[];
  sorting: SortingState;
} {
  const p = new URLSearchParams(search);
  const valid = new Set<string>(METRICS.map((m) => m.key));
  const cols =
    (p
      .get('cols')
      ?.split(',')
      .filter((c) => valid.has(c)) as MetricKey[] | undefined) ?? DEFAULT_SCREENER_COLUMNS;
  const [sortKey, sortDir] = (p.get('sort') ?? 'marketCap:desc').split(':');
  return {
    filters: {
      q: p.get('q') ?? '',
      sectors: p.get('sector')?.split(',').filter(Boolean) ?? [],
      peMax: p.get('pe_max') ?? '',
      pbMax: p.get('pb_max') ?? '',
      roeMin: p.get('roe_min') ?? '',
      dyMin: p.get('dy_min') ?? '',
      deMax: p.get('de_max') ?? '',
      liquidOnly: p.get('liquid') === '1',
    },
    cols: cols.length ? cols : DEFAULT_SCREENER_COLUMNS,
    sorting: sortKey ? [{ id: sortKey, desc: sortDir !== 'asc' }] : [],
  };
}

function writeUrl(f: Filters, cols: MetricKey[], sorting: SortingState) {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.sectors.length) p.set('sector', f.sectors.join(','));
  if (f.peMax) p.set('pe_max', f.peMax);
  if (f.pbMax) p.set('pb_max', f.pbMax);
  if (f.roeMin) p.set('roe_min', f.roeMin);
  if (f.dyMin) p.set('dy_min', f.dyMin);
  if (f.deMax) p.set('de_max', f.deMax);
  if (f.liquidOnly) p.set('liquid', '1');
  if (cols.join(',') !== DEFAULT_SCREENER_COLUMNS.join(',')) p.set('cols', cols.join(','));
  const s = sorting[0];
  if (s && !(s.id === 'marketCap' && s.desc)) p.set('sort', `${s.id}:${s.desc ? 'desc' : 'asc'}`);
  const qs = p.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
}

const num = (s: string) => (s.trim() === '' ? null : Number(s));

export function applyFilters(rows: readonly StockMetricsRow[], f: Filters): StockMetricsRow[] {
  const q = f.q.trim().toLowerCase();
  const peMax = num(f.peMax);
  const pbMax = num(f.pbMax);
  const roeMin = num(f.roeMin);
  const dyMin = num(f.dyMin);
  const deMax = num(f.deMax);
  return rows.filter((r) => {
    if (q && !r.ticker.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) return false;
    if (f.sectors.length && (!r.sector || !f.sectors.includes(r.sector))) return false;
    if (peMax !== null && (r.pe === null || r.pe > peMax)) return false;
    if (pbMax !== null && (r.pb === null || r.pb > pbMax)) return false;
    if (roeMin !== null && (r.roe === null || r.roe * 100 < roeMin)) return false;
    if (dyMin !== null && (r.dividendYield === null || r.dividendYield * 100 < dyMin)) return false;
    if (deMax !== null && (r.debtToEquity === null || r.debtToEquity > deMax)) return false;
    if (f.liquidOnly && r.illiquid) return false;
    return true;
  });
}

function valueClass(key: MetricKey, v: number | null): string {
  if (!COLORED.includes(key)) return '';
  const d = direction(v);
  return d === 'up' ? 'text-up' : d === 'down' ? 'text-down' : '';
}

// Хуудас ачаалагдах үеийн query-г нэг удаа барина (state → URL бичсэн ч дахин mount хийхгүй)
let initialSearch: string | null = null;
const getInitialSearch = () => (initialSearch ??= window.location.search);
const noopSubscribe = () => () => {};

/**
 * Server дээр анхдагч шүүлтүүрээр render хийнэ (layout shift-гүй). Browser дээр URL-д параметр байвал
 * hydration-ий дараа түүгээр нь дахин mount хийнэ (share хийсэн линк сэргээгдэнэ).
 */
export default function Screener(props: Props) {
  const search = useSyncExternalStore(noopSubscribe, getInitialSearch, () => '');
  return <ScreenerInner key={search} initial={readUrl(search)} {...props} />;
}

function ScreenerInner({
  asOf,
  rows,
  sectors,
  basePath,
  initial,
}: Props & { initial: ReturnType<typeof readUrl> }) {
  const [filters, setFilters] = useState<Filters>(initial.filters);
  const [cols, setCols] = useState<MetricKey[]>(initial.cols);
  const [sorting, setSorting] = useState<SortingState>(initial.sorting);
  const [selected, setSelected] = useState<string[]>([]);
  // Mobile дээр шүүлтүүрийг анхдагчаар нуух (жагсаалт эхэнд харагдана)
  const [showFilters, setShowFilters] = useState(false);

  // state → URL (mount үед бичихгүй: state нь URL-тэй аль хэдийн ижил)
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    writeUrl(filters, cols, sorting);
  }, [filters, cols, sorting]);

  const data = useMemo(() => applyFilters(rows, filters), [rows, filters]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) =>
    setFilters((f) => ({ ...f, [k]: v }));
  const toggleSelect = (t: string) =>
    setSelected((s) =>
      s.includes(t) ? s.filter((x) => x !== t) : s.length < MAX_COMPARE ? [...s, t] : s,
    );

  const columns = useMemo<ColumnDef<Features, StockMetricsRow>[]>(
    () => [
      {
        id: 'select',
        header: () => <span className="sr-only">Харьцуулахаар сонгох</span>,
        cell: ({ row }) => (
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={selected.includes(row.original.ticker)}
            disabled={!selected.includes(row.original.ticker) && selected.length >= MAX_COMPARE}
            onChange={() => toggleSelect(row.original.ticker)}
            aria-label={`${row.original.ticker}-г харьцуулахаар сонгох`}
          />
        ),
        enableSorting: false,
      },
      {
        id: 'ticker',
        accessorKey: 'ticker',
        header: 'Хувьцаа',
        cell: ({ row }) => (
          <a
            href={`${basePath}/stocks/${row.original.ticker}`}
            className="group flex min-w-28 flex-col"
          >
            <span className="font-bold group-hover:text-accent">{row.original.ticker}</span>
            <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-fg-muted">
              {row.original.sector ?? '—'}
              {row.original.illiquid && (
                <span
                  className="rounded-full bg-warn-soft px-1.5 py-px text-[10px] font-semibold text-warn"
                  title="Хөрвөх чадвар сул: 30 өдрийн дундаж арилжаа эсвэл арилжаа хийгдсэн өдрийн хувь босгоос доош"
                >
                  Сул арилжаа
                </span>
              )}
            </span>
          </a>
        ),
      },
      ...cols.map<ColumnDef<Features, StockMetricsRow>>((key) => {
        const def = METRIC_BY_KEY[key];
        return {
          id: key,
          accessorFn: (r) => r[key],
          sortFn: (a, b, id) => {
            const x = a.getValue<number | null>(id);
            const y = b.getValue<number | null>(id);
            if (x === null && y === null) return 0;
            if (x === null) return 1; // null-ууд үргэлж доор
            if (y === null) return -1;
            return x - y;
          },
          header: () => (
            <span className="inline-flex items-center gap-1" title={def.label}>
              {def.short}
              {MONEY.has(def.format) && <span className="font-normal">₮</span>}
            </span>
          ),
          cell: ({ row }) => {
            const v = row.original[key];
            const note = metricSourceNote(def, row.original);
            return (
              <span
                className={`num whitespace-nowrap ${valueClass(key, v)}`}
                title={`${def.formula}${note.length ? `\n${note.join('\n')}` : ''}`}
              >
                {key === 'pe' && row.original.negativeEarnings ? (
                  <span className="text-fg-muted">алдагдал</span>
                ) : MONEY.has(def.format) ? (
                  // ₮ тэмдгийг толгойд нэг удаа харуулна (хүснэгтийг нягт байлгах)
                  formatMetric(v, def.format).replace(/\s?₮$/, '')
                ) : (
                  formatMetric(v, def.format)
                )}
              </span>
            );
          },
        };
      }),
    ],
    [cols, selected, basePath],
  );

  const table = useTable({
    features,
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
  });
  const sortedRows = table.getRowModel().rows;

  const inputCls =
    'glass-flat w-full rounded-xl px-3 py-2 text-sm placeholder:text-fg-muted focus:border-[var(--accent)] focus:outline-none';
  const activeFilters =
    filters.sectors.length +
    [filters.peMax, filters.pbMax, filters.roeMin, filters.dyMin, filters.deMax].filter(Boolean)
      .length +
    Number(filters.liquidOnly) +
    Number(!!filters.q);

  // KPI: шүүлтүүрт тэнцсэн хувьцаанууд
  const kpi = {
    cap: data.reduce((a, r) => a + (r.marketCap ?? 0), 0),
    pe: median(data.map((r) => r.pe)),
    roe: median(data.map((r) => r.roe)),
    dy: median(data.map((r) => r.dividendYield)),
    illiquid: data.filter((r) => r.illiquid).length,
  };
  const all = {
    pe: median(rows.map((r) => r.pe)),
    roe: median(rows.map((r) => r.roe)),
    dy: median(rows.map((r) => r.dividendYield)),
  };
  const vsAll = (v: number | null, base: number | null, points: boolean, hib: boolean) => (
    <Delta
      value={v === null || base === null ? null : points ? v - base : base ? v / base - 1 : null}
      points={points}
      higherIsBetter={hib}
      suffix="зах зээлээс"
    />
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 lg:pl-[304px]">
        <h1 className="mr-2 text-[22px] font-bold tracking-tight">Хувьцааны жагсаалт</h1>
        <span
          className="glass-flat num rounded-full px-4 py-1.5 text-sm font-bold"
          aria-live="polite"
        >
          {data.length} <span className="font-medium text-fg-muted">/ {rows.length}</span>
        </span>
        {activeFilters > 0 && (
          <button
            type="button"
            onClick={() => setFilters(EMPTY)}
            className="text-sm font-semibold text-accent hover:underline"
          >
            Цэвэрлэх ({activeFilters})
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          aria-controls="screener-filters"
          className={`${chipClass(showFilters)} lg:hidden`}
        >
          Шүүлтүүр{activeFilters > 0 ? ` (${activeFilters})` : ''}
        </button>
        <label className="ml-auto w-full sm:w-72">
          <span className="sr-only">Хайх</span>
          <input
            className={inputCls}
            type="search"
            placeholder="Тикер эсвэл нэрээр хайх…"
            value={filters.q}
            onChange={(e) => set('q', e.target.value)}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside
          id="screener-filters"
          className={`min-w-0 space-y-6 lg:sticky lg:top-20 lg:block lg:self-start ${showFilters ? '' : 'hidden'}`}
          aria-label="Шүүлтүүр"
        >
          <section className="glass space-y-5 rounded-xl p-4">
            <div>
              <h2 className="lbl mb-3">Салбар</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Салбар">
                <button
                  type="button"
                  aria-pressed={filters.sectors.length === 0}
                  onClick={() => set('sectors', [])}
                  className={chipClass(filters.sectors.length === 0)}
                >
                  Бүгд
                </button>
                {sectors.map((x) => {
                  const on = filters.sectors.includes(x);
                  return (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set(
                          'sectors',
                          on ? filters.sectors.filter((y) => y !== x) : [...filters.sectors, x],
                        )
                      }
                      className={chipClass(on)}
                    >
                      {x}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <h2 className="lbl mb-3">Үзүүлэлтийн муж</h2>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ['peMax', 'P/E ≤'],
                    ['pbMax', 'P/B ≤'],
                    ['roeMin', 'ROE ≥ %'],
                    ['dyMin', 'Өгөөж ≥ %'],
                    ['deMax', 'D/E ≤'],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k}>
                    <span className="text-xs font-semibold text-fg-muted">{label}</span>
                    <input
                      className={`${inputCls} num mt-1`}
                      inputMode="decimal"
                      placeholder="—"
                      value={filters[k]}
                      onChange={(e) => set(k, e.target.value.replace(/[^\d.]/g, ''))}
                    />
                  </label>
                ))}
              </div>
              <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl bg-surface-strong px-3 py-2.5 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--accent)]"
                  checked={filters.liquidOnly}
                  onChange={(e) => set('liquidOnly', e.target.checked)}
                />
                Хөрвөх чадвар сайныг л
              </label>
            </div>
          </section>

          <section className="glass rounded-xl p-4">
            <h2 className="lbl mb-3">Багана</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Багана">
              {METRICS.map((m) => {
                const on = cols.includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setCols((c) => (on ? c.filter((x) => x !== m.key) : [...c, m.key]))
                    }
                    className={chipClass(on)}
                  >
                    {m.short}
                  </button>
                );
              })}
            </div>
          </section>
        </aside>

        <div className="min-w-0 space-y-6">
          <section
            className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
            aria-label="Шүүлтүүрийн нэгтгэл"
          >
            <div className="glass rounded-[10px] px-3 py-2.5">
              <p className="lbl">Үнэлгээ, ₮</p>
              <p className="num mt-0.5 text-xl font-semibold whitespace-nowrap">
                {abbreviate(kpi.cap)}
              </p>
              <p className="mt-1 text-xs text-fg-muted sm:text-sm">
                {data.length} хувьцаа{kpi.illiquid > 0 && ` · ${kpi.illiquid} нь хөрвөх чадвар сул`}
              </p>
            </div>
            <div className="glass rounded-[10px] px-3 py-2.5">
              <p className="lbl">Медиан P/E</p>
              <p className="num mt-0.5 text-xl font-semibold">
                {kpi.pe === null ? '—' : `${formatNumber(kpi.pe, { min: 1, max: 1 })}x`}
              </p>
              <p className="mt-1 text-xs sm:text-sm">{vsAll(kpi.pe, all.pe, false, false)}</p>
            </div>
            <div className="glass rounded-[10px] px-3 py-2.5">
              <p className="lbl">Медиан ROE</p>
              <p className="num mt-0.5 text-xl font-semibold">
                {formatPercent(kpi.roe, { digits: 1 })}
              </p>
              <p className="mt-1 text-xs sm:text-sm">{vsAll(kpi.roe, all.roe, true, true)}</p>
            </div>
            <div className="glass rounded-[10px] px-3 py-2.5">
              <p className="lbl">Медиан ногдол ашгийн өгөөж</p>
              <p className="num mt-0.5 text-xl font-semibold">
                {formatPercent(kpi.dy, { digits: 1 })}
              </p>
              <p className="mt-1 text-xs sm:text-sm">{vsAll(kpi.dy, all.dy, true, true)}</p>
            </div>
          </section>

          <section className="glass overflow-hidden rounded-3xl" aria-labelledby="screener-title">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
              <h2 id="screener-title" className="text-base font-semibold">
                Хувьцаа{' '}
                {asOf && <span className="text-sm font-normal text-fg-muted">· {asOf}</span>}
              </h2>
              <span className="lbl">Толгой дээр дарж эрэмбэлнэ · ☐ харьцуулах</span>
            </div>

            <div className="relative mt-3 hidden overflow-x-auto md:block">
              <table className="data-table w-full text-sm">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id} className="border-b border-border">
                      {hg.headers.map((h) => {
                        const sorted = h.column.getIsSorted();
                        const canSort = h.column.getCanSort();
                        const def = METRIC_BY_KEY[h.column.id as MetricKey];
                        return (
                          <th
                            key={h.id}
                            scope="col"
                            aria-sort={
                              sorted === 'asc'
                                ? 'ascending'
                                : sorted === 'desc'
                                  ? 'descending'
                                  : undefined
                            }
                            className={`px-2 py-2 text-xs font-semibold whitespace-nowrap text-fg-muted first:pl-4 last:pr-4 ${h.column.id === 'ticker' || h.column.id === 'select' ? 'text-left' : 'text-right'}`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {canSort ? (
                                <button
                                  type="button"
                                  onClick={h.column.getToggleSortingHandler()}
                                  title={def ? `${def.label}: ${def.formula}` : undefined}
                                  className="inline-flex items-center gap-1 hover:text-fg"
                                >
                                  {flexRender(h.column.columnDef.header, h.getContext())}
                                  <span aria-hidden="true">
                                    {sorted === 'asc' ? '↑' : sorted === 'desc' ? '↓' : '↕'}
                                  </span>
                                </button>
                              ) : (
                                flexRender(h.column.columnDef.header, h.getContext())
                              )}
                            </span>
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-b border-border last:border-0 hover:bg-surface-hover ${selected.includes(row.original.ticker) ? 'bg-accent-soft' : ''}`}
                    >
                      {row.getAllCells().map((cell) => (
                        <td
                          key={cell.id}
                          className={`px-2 py-2 first:pl-4 last:pr-4 ${cell.column.id === 'ticker' || cell.column.id === 'select' ? 'text-left' : 'text-right'}`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {sortedRows.length === 0 && (
                <p className="py-10 text-center text-sm text-fg-muted">
                  Шүүлтүүрт тохирох хувьцаа алга
                </p>
              )}
            </div>

            <ul className="space-y-3 p-4 md:hidden">
              {sortedRows.map(({ original: r }) => (
                <li key={r.ticker} className="rounded-2xl bg-surface-strong p-4">
                  <div className="flex items-start justify-between gap-3">
                    <a href={`${basePath}/stocks/${r.ticker}`} className="min-w-0">
                      <p className="font-bold">{r.ticker}</p>
                      <p className="truncate text-xs text-fg-muted">{r.name}</p>
                    </a>
                    <div className="text-right">
                      <p className="num font-bold">{formatMetric(r.price, 'money')}</p>
                      <p
                        className={`num text-xs font-semibold ${valueClass('change1d', r.change1d)}`}
                      >
                        {formatMetric(r.change1d, 'percentSigned')}
                      </p>
                    </div>
                  </div>
                  {r.illiquid && (
                    <p className="mt-2 inline-block rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">
                      Хөрвөх чадвар сул
                    </p>
                  )}
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    {cols
                      .filter((k) => k !== 'price' && k !== 'change1d')
                      .slice(0, 6)
                      .map((k) => (
                        <div key={k}>
                          <dt className="text-fg-muted">{METRIC_BY_KEY[k].short}</dt>
                          <dd className={`num font-semibold ${valueClass(k, r[k])}`}>
                            {formatMetric(r[k], METRIC_BY_KEY[k].format)}
                          </dd>
                        </div>
                      ))}
                  </dl>
                  <label className="mt-3 flex items-center gap-2 text-xs text-fg-muted">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--accent)]"
                      checked={selected.includes(r.ticker)}
                      disabled={!selected.includes(r.ticker) && selected.length >= MAX_COMPARE}
                      onChange={() => toggleSelect(r.ticker)}
                    />
                    Харьцуулах
                  </label>
                </li>
              ))}
              {sortedRows.length === 0 && (
                <li className="py-6 text-center text-sm text-fg-muted">
                  Шүүлтүүрт тохирох хувьцаа алга
                </li>
              )}
            </ul>
            <p className="px-5 py-4 text-xs text-fg-muted">
              Хөрвөх чадвар сул: 30 өдрийн дундаж арилжаа эсвэл арилжаа хийгдсэн өдрийн хувь босгоос
              доош. Томьёо: баганын толгой дээр hover хийх эсвэл /methodology.
            </p>
          </section>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="glass-overlay fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-full py-2 pr-2 pl-5 md:bottom-6">
          <p className="text-sm">
            <span className="font-bold">{selected.join(', ')}</span>
            <span className="text-fg-muted">
              {' '}
              · {selected.length}/{MAX_COMPARE}
            </span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSelected([])}
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-fg-muted hover:text-fg"
            >
              Болих
            </button>
            <a
              href={`${basePath}/compare?t=${selected.join(',')}`}
              aria-disabled={selected.length < 2}
              className={`rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-accent-fg ${selected.length < 2 ? 'pointer-events-none opacity-50' : ''}`}
            >
              Харьцуулах →
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
