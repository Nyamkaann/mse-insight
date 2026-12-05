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
import { direction } from '@/lib/format';
import { InfoTip } from '@/components/ui/Tooltip';

interface Props {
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
  rows,
  sectors,
  basePath,
  initial,
}: Props & { initial: ReturnType<typeof readUrl> }) {
  const [filters, setFilters] = useState<Filters>(initial.filters);
  const [cols, setCols] = useState<MetricKey[]>(initial.cols);
  const [sorting, setSorting] = useState<SortingState>(initial.sorting);
  const [selected, setSelected] = useState<string[]>([]);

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
            className="group flex min-w-40 flex-col"
          >
            <span className="flex items-center gap-1.5 font-semibold group-hover:text-accent">
              {row.original.ticker}
              {row.original.illiquid && (
                <span
                  className="rounded-full bg-warn-soft px-1.5 py-px text-[10px] font-medium text-warn"
                  title="Хөрвөх чадвар сул: 30 өдрийн дундаж арилжаа эсвэл арилжаа хийгдсэн өдрийн хувь босгоос доош"
                >
                  Хөрвөх чадвар сул
                </span>
              )}
            </span>
            <span className="truncate text-xs text-fg-muted">{row.original.sector ?? '—'}</span>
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

  return (
    <div className="space-y-4">
      {/* Шүүлтүүр */}
      <div className="glass space-y-4 rounded-2xl p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1">
            <span className="lbl">Хайх</span>
            <input
              className={`${inputCls} mt-1`}
              type="search"
              placeholder="Тикер эсвэл нэр"
              value={filters.q}
              onChange={(e) => set('q', e.target.value)}
            />
          </label>
          {(
            [
              ['peMax', 'P/E ≤'],
              ['pbMax', 'P/B ≤'],
              ['roeMin', 'ROE ≥ %'],
              ['dyMin', 'Өгөөж ≥ %'],
              ['deMax', 'D/E ≤'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="w-24">
              <span className="lbl">{label}</span>
              <input
                className={`${inputCls} num mt-1`}
                inputMode="decimal"
                value={filters[k]}
                onChange={(e) => set(k, e.target.value.replace(/[^\d.]/g, ''))}
              />
            </label>
          ))}
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-[var(--accent)]"
              checked={filters.liquidOnly}
              onChange={(e) => set('liquidOnly', e.target.checked)}
            />
            Хөрвөх чадвар сайныг л харуулах
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Салбар">
          <span className="lbl mr-1">Салбар</span>
          {sectors.map((s) => {
            const on = filters.sectors.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  set(
                    'sectors',
                    on ? filters.sectors.filter((x) => x !== s) : [...filters.sectors, s],
                  )
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on ? 'border-transparent bg-accent text-accent-fg' : 'border-border text-fg-muted hover:text-fg'}`}
              >
                {s}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm text-fg-muted" aria-live="polite">
            <span className="num font-semibold text-fg">{data.length}</span> / {rows.length} хувьцаа
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilters(EMPTY)}
              className="rounded-lg px-3 py-1.5 text-sm text-fg-muted hover:text-fg"
            >
              Цэвэрлэх
            </button>
            <details className="relative">
              <summary className="glass-flat cursor-pointer list-none rounded-lg px-3 py-1.5 text-sm">
                Багана ▾
              </summary>
              <div className="glass-overlay absolute right-0 z-30 mt-2 grid max-h-80 w-64 gap-1 overflow-auto rounded-xl p-3">
                {METRICS.map((m) => (
                  <label key={m.key} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--accent)]"
                      checked={cols.includes(m.key)}
                      onChange={(e) =>
                        setCols((c) =>
                          e.target.checked ? [...c, m.key] : c.filter((x) => x !== m.key),
                        )
                      }
                    />
                    {m.label}
                  </label>
                ))}
              </div>
            </details>
          </div>
        </div>
      </div>

      {/* Desktop хүснэгт */}
      <div className="glass hidden overflow-x-auto rounded-2xl md:block">
        <table className="w-full text-sm">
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
                      className={`px-3 py-2.5 text-xs font-semibold text-fg-muted ${h.column.id === 'ticker' || h.column.id === 'select' ? 'text-left' : 'text-right'}`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {canSort ? (
                          <button
                            type="button"
                            onClick={h.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1 hover:text-fg"
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            <span aria-hidden="true">
                              {sorted === 'asc' ? '▲' : sorted === 'desc' ? '▼' : ''}
                            </span>
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                        {def && (
                          <InfoTip
                            label={`${def.label}: томьёо`}
                            content={
                              <>
                                <strong>{def.label}</strong>
                                <br />
                                {def.formula}
                              </>
                            }
                          />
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
                className="border-b border-border last:border-0 hover:bg-surface-hover"
              >
                {row.getAllCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={`px-3 py-2.5 ${cell.column.id === 'ticker' || cell.column.id === 'select' ? 'text-left' : 'text-right'}`}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {sortedRows.length === 0 && (
          <p className="py-10 text-center text-sm text-fg-muted">Шүүлтүүрт тохирох хувьцаа алга</p>
        )}
      </div>

      {/* Mobile карт */}
      <ul className="space-y-3 md:hidden">
        {sortedRows.map(({ original: r }) => (
          <li key={r.ticker} className="glass-flat rounded-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <a href={`${basePath}/stocks/${r.ticker}`} className="min-w-0">
                <p className="font-semibold">{r.ticker}</p>
                <p className="truncate text-xs text-fg-muted">{r.name}</p>
              </a>
              <div className="text-right">
                <p className="num font-semibold">{formatMetric(r.price, 'money')}</p>
                <p className={`num text-xs ${valueClass('change1d', r.change1d)}`}>
                  {formatMetric(r.change1d, 'percentSigned')}
                </p>
              </div>
            </div>
            {r.illiquid && (
              <p className="mt-2 inline-block rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">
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
                    <dd className={`num font-medium ${valueClass(k, r[k])}`}>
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
      </ul>

      {selected.length > 0 && (
        <div className="glass-overlay fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl px-4 py-3 md:bottom-6">
          <p className="text-sm">
            <span className="font-semibold">{selected.join(', ')}</span>
            <span className="text-fg-muted">
              {' '}
              · {selected.length}/{MAX_COMPARE}
            </span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSelected([])}
              className="rounded-lg px-3 py-1.5 text-sm text-fg-muted hover:text-fg"
            >
              Болих
            </button>
            <a
              href={`${basePath}/compare?t=${selected.join(',')}`}
              aria-disabled={selected.length < 2}
              className={`rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg ${selected.length < 2 ? 'pointer-events-none opacity-50' : ''}`}
            >
              Харьцуулах
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
