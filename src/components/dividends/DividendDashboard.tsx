import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DividendCompany, DividendDataset } from '@/lib/dividend-dashboard-data';
import { median } from '@/lib/core/metrics';
import { changeVs } from '@/lib/core/compare';
import { abbreviate, formatMNT, formatNumber, formatPercent, MINUS } from '@/lib/format';
import MultiLineChart from '@/components/charts/svg/MultiLineChart';
import BarChart from '@/components/charts/svg/BarChart';
import DonutChart from '@/components/charts/svg/DonutChart';
import {
  chipClass,
  Delta,
  getInitialSearch,
  noopSubscribe,
  segClass,
  SERIES_VARS,
} from '@/components/ui/dash';

const MAX = 5;
type Metric = 'dps' | 'growth' | 'total';
type View = 'line' | 'bar' | 'pie';
const METRIC: Record<
  Metric,
  { label: string; fmt: (v: number) => string; axis: (v: number) => string }
> = {
  dps: {
    label: 'DPS, ₮/хувьцаа',
    fmt: (v) => formatMNT(v, { max: v < 10 ? 2 : 0 }),
    axis: (v) => formatNumber(v, { max: v < 10 ? 2 : 0 }),
  },
  growth: {
    label: 'Өсөлт (эхлэл = 100)',
    fmt: (v) => formatNumber(v, { max: 0 }),
    axis: (v) => formatNumber(v, { max: 0 }),
  },
  total: { label: 'Нийт дүн', fmt: (v) => `${abbreviate(v)} ₮`, axis: (v) => abbreviate(v, 0) },
};

interface State {
  tickers: string[];
  year: number;
  metric: Metric;
  view: View;
  sector: string;
}

function readState(search: string, data: DividendDataset): State {
  const p = new URLSearchParams(search);
  const valid = new Set(data.companies.map((c) => c.ticker));
  const t = [
    ...new Set(
      (p.get('t') ?? '')
        .toUpperCase()
        .split(',')
        .filter((x) => valid.has(x)),
    ),
  ].slice(0, MAX);
  const y = Number(p.get('y'));
  return {
    tickers: t.length ? t : data.companies.slice(0, MAX).map((c) => c.ticker),
    year: data.years.includes(y) ? y : data.years.at(-1)!,
    metric: p.get('m') === 'total' ? 'total' : p.get('m') === 'growth' ? 'growth' : 'dps',
    view: (['line', 'bar', 'pie'] as const).find((v) => v === p.get('v')) ?? 'line',
    sector: p.get('s') ?? 'Бүгд',
  };
}

function writeState(s: State, data: DividendDataset) {
  const p = new URLSearchParams();
  p.set('t', s.tickers.join(','));
  if (s.year !== data.years.at(-1)) p.set('y', String(s.year));
  if (s.metric !== 'dps') p.set('m', s.metric);
  if (s.view !== 'line') p.set('v', s.view);
  if (s.sector !== 'Бүгд') p.set('s', s.sector);
  window.history.replaceState(null, '', `${window.location.pathname}?${p.toString()}`);
}

export default function DividendDashboard({
  data,
  basePath,
}: {
  data: DividendDataset;
  basePath: string;
}) {
  const search = useSyncExternalStore(noopSubscribe, getInitialSearch, () => '');
  return (
    <Dashboard key={search} initial={readState(search, data)} data={data} basePath={basePath} />
  );
}

function ScoreBar({ score }: { score: number }) {
  const tone = score >= 70 ? 'var(--accent)' : score >= 40 ? 'var(--series-3)' : 'var(--warn)';
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-strong"
        aria-hidden="true"
      >
        <span
          className="block h-full rounded-full"
          style={{ width: `${score}%`, background: tone }}
        />
      </span>
      <span className="num w-7 text-right font-semibold">{score}</span>
    </span>
  );
}

function Dashboard({
  initial,
  data,
  basePath,
}: {
  initial: State;
  data: DividendDataset;
  basePath: string;
}) {
  const [s, setS] = useState<State>(initial);
  const [q, setQ] = useState('');
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((x) => ({ ...x, [k]: v }));
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    writeState(s, data);
  }, [s, data]);

  const byTicker = useMemo(() => new Map(data.companies.map((c) => [c.ticker, c])), [data]);
  const selected = s.tickers.map((t) => byTicker.get(t)).filter((c): c is DividendCompany => !!c);
  const colorOf = (t: string) => SERIES_VARS[s.tickers.indexOf(t) % SERIES_VARS.length]!;
  const yi = data.years.indexOf(s.year);
  const sectors = [
    'Бүгд',
    ...[...new Set(data.companies.map((c) => c.sector))].sort((a, b) => a.localeCompare(b, 'mn')),
  ];
  const toggle = (t: string) =>
    set(
      'tickers',
      s.tickers.includes(t)
        ? s.tickers.filter((x) => x !== t)
        : s.tickers.length < MAX
          ? [...s.tickers, t]
          : s.tickers,
    );
  const list = [...data.companies]
    .sort((a, b) => Number(s.tickers.includes(b.ticker)) - Number(s.tickers.includes(a.ticker)))
    .filter(
      (c) =>
        (s.sector === 'Бүгд' || c.sector === s.sector) &&
        (!q || `${c.ticker} ${c.name}`.toLowerCase().includes(q.toLowerCase())),
    );

  // KPI (сонгосон компаниуд, сонгосон жил vs өмнөх жил)
  const paying = selected.filter((c) => (c.dps[yi] ?? 0) > 0).length;
  const payingPrev = yi > 0 ? selected.filter((c) => (c.dps[yi - 1] ?? 0) > 0).length : null;
  const dpsGrowth = selected.map((c) =>
    yi > 0 ? changeVs(c.dps[yi] ?? null, c.dps[yi - 1] ?? null, false) : null,
  );
  const medGrowth = median(dpsGrowth);
  const knownTotals = selected.map((c) => c.total[yi]).filter((v): v is number => v !== null);
  const sumTotal = knownTotals.length ? knownTotals.reduce((a, v) => a + v, 0) : null;
  const medStreak = median(selected.map((c) => c.streak));
  const medScore = median(selected.map((c) => c.score));

  const spec = METRIC[s.metric];
  /** Өсөлт: компани бүрийн эхний тараасан жилийг 100 болгоно (хэмжээ ялгаатай DPS-ийг харьцуулах) */
  const values = (c: DividendCompany): Array<number | null> => {
    if (s.metric === 'total') return c.total;
    if (s.metric === 'dps') return c.dps;
    const base = c.dps.find((v) => v !== null && v > 0);
    return c.dps.map((v) => (v !== null && base ? (v / base) * 100 : null));
  };
  const pieAllowed = s.metric === 'total';
  const view: View = s.view === 'pie' && !pieAllowed ? 'line' : s.view;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 lg:pl-[324px]">
        <h1 className="mr-2 text-[22px] font-bold tracking-tight">Ногдол ашиг</h1>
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
            className="min-h-7 text-sm font-semibold text-accent hover:underline"
          >
            Цэвэрлэх
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside
          className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:self-start"
          aria-label="Шүүлтүүр"
        >
          <section className="glass space-y-5 rounded-xl p-4">
            <div>
              <h2 className="lbl mb-3">Салбар</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Салбар">
                {sectors.map((x) => (
                  <button
                    key={x}
                    type="button"
                    aria-pressed={s.sector === x}
                    onClick={() => set('sector', x)}
                    className={chipClass(s.sector === x)}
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
              <ul className="mt-3 max-h-60 space-y-1 overflow-y-auto pr-1 lg:max-h-[30rem]">
                {list.map((c) => {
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
                        <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">
                          {c.name}
                        </span>
                        <span
                          className="num text-xs font-semibold text-fg-muted"
                          title="Тогтвортой байдлын оноо"
                        >
                          {c.score}
                        </span>
                      </label>
                    </li>
                  );
                })}
                {list.length === 0 && (
                  <li className="py-4 text-center text-sm text-fg-muted">Олдсонгүй</li>
                )}
              </ul>
              <p className="mt-2 text-xs text-fg-muted">
                Тогтвортой байдлын оноогоор эрэмбэлсэн. Хамгийн ихдээ {MAX}.
              </p>
            </div>
          </section>
        </aside>

        <div className="min-w-0 space-y-6">
          <section
            className="glass flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3"
            aria-label="Тайлант жил"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="lbl">Тайлант жил</span>
              <div
                role="radiogroup"
                aria-label="Тайлант жил"
                className="flex flex-wrap rounded-lg border border-border bg-surface-strong p-0.5"
              >
                {data.years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    role="radio"
                    aria-checked={s.year === y}
                    onClick={() => set('year', y)}
                    className={segClass(s.year === y)}
                  >
                    {y}
                  </button>
                ))}
              </div>
            </div>
            <span className="text-xs text-fg-muted">
              Тайлант жил = ашиг олсон жил · харьцуулах суурь: өмнөх жил
            </span>
          </section>

          {selected.length === 0 ? (
            <div className="glass rounded-xl p-8 text-center">
              <p className="font-semibold">Компани сонгоно уу</p>
            </div>
          ) : (
            <>
              <section
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
                aria-label="Нэгтгэл"
              >
                <div className="glass rounded-xl p-4">
                  <p className="lbl">Тараасан компани · {s.year}</p>
                  <p className="num mt-0.5 text-xl font-semibold">
                    {paying} <span className="text-lg text-fg-muted">/ {selected.length}</span>
                  </p>
                  <p className="mt-1 text-sm text-fg-muted">
                    {payingPrev !== null ? `Өмнөх жил ${payingPrev}` : '—'}
                  </p>
                </div>
                <div className="glass rounded-xl p-4">
                  <p className="lbl">Медиан DPS өсөлт</p>
                  <p className="num mt-0.5 text-xl font-semibold">
                    {medGrowth === null
                      ? '—'
                      : `${medGrowth < 0 ? MINUS : '+'}${Math.abs(medGrowth * 100).toFixed(0)}%`}
                  </p>
                  <p className="mt-1 text-sm">
                    <Delta
                      value={medGrowth}
                      points={false}
                      higherIsBetter={true}
                      suffix="өмнөх жилээс"
                    />
                  </p>
                </div>
                <div className="glass rounded-xl p-4">
                  <p className="lbl">Нийт дүн, ₮ · {s.year}</p>
                  <p className="num mt-0.5 text-xl font-semibold">
                    {sumTotal === null ? '—' : abbreviate(sumTotal)}
                  </p>
                  <p className="mt-1 text-sm text-fg-muted">
                    {knownTotals.length}/{selected.length} компанийн мэдэгдэлд дүн дурдсан
                  </p>
                </div>
                <div className="glass rounded-xl p-4">
                  <p className="lbl">Медиан тасралтгүй жил · оноо</p>
                  <p className="num mt-0.5 text-xl font-semibold">
                    {medStreak === null ? '—' : formatNumber(medStreak, { max: 1 })}
                    <span className="text-lg text-fg-muted">
                      {' '}
                      жил · {medScore === null ? '—' : Math.round(medScore)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-fg-muted">Тогтвортой байдлын оноо 0–100</p>
                </div>
              </section>

              <section className="glass rounded-xl p-4" aria-label="График">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div role="radiogroup" aria-label="Үзүүлэлт" className="flex flex-wrap gap-2">
                    {(Object.keys(METRIC) as Metric[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={s.metric === m}
                        onClick={() => set('metric', m)}
                        className={chipClass(s.metric === m)}
                      >
                        {METRIC[m].label}
                      </button>
                    ))}
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Харагдац"
                    className="flex rounded-lg border border-border bg-surface-strong p-0.5"
                  >
                    {(
                      [
                        ['line', '↗ Он жилээр'],
                        ['bar', '▮ Багана'],
                        ['pie', '◔ Дугуй'],
                      ] as const
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={view === v}
                        disabled={v === 'pie' && !pieAllowed}
                        title={
                          v === 'pie' && !pieAllowed ? 'Дугуй харагдац зөвхөн нийт дүнд' : undefined
                        }
                        onClick={() => set('view', v)}
                        className={`${segClass(view === v)} disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {view === 'line' && (
                  <MultiLineChart
                    categories={data.years.map(String)}
                    highlight={String(s.year)}
                    format={spec.axis}
                    label={`${spec.label}: ${selected.map((c) => `${c.ticker} ${values(c)[yi] === null ? '—' : spec.fmt(values(c)[yi]!)}`).join(', ')}`}
                    series={selected.map((c) => ({
                      id: c.ticker,
                      label: c.ticker,
                      color: colorOf(c.ticker),
                      values: values(c),
                    }))}
                  />
                )}
                {view === 'bar' && (
                  <BarChart
                    label={`${spec.label}, ${s.year}`}
                    format={spec.fmt}
                    items={selected.map((c) => ({
                      id: c.ticker,
                      label: c.ticker,
                      color: colorOf(c.ticker),
                      value: values(c)[yi] ?? null,
                    }))}
                  />
                )}
                {view === 'pie' && (
                  <DonutChart
                    title={`Нийт · ${s.year}`}
                    label={`Ногдол ашгийн нийт дүнгийн эзлэх хувь, ${s.year}`}
                    format={spec.fmt}
                    items={selected.map((c) => ({
                      id: c.ticker,
                      label: c.ticker,
                      color: colorOf(c.ticker),
                      value: c.total[yi] ?? 0,
                    }))}
                  />
                )}
                {s.metric === 'total' && (
                  <p className="mt-2 text-xs text-fg-muted">
                    Мэдэгдэлд нийт дүн дурдаагүй жилүүд хоосон харагдана.
                  </p>
                )}
              </section>

              <section
                className="glass overflow-hidden rounded-3xl"
                aria-labelledby="history-title"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
                  <h2 id="history-title" className="text-base font-semibold">
                    Түүх · DPS, ₮/хувьцаа
                  </h2>
                  <span className="lbl">Доорх тоо: өмнөх жилтэй харьцуулсан өөрчлөлт</span>
                </div>
                <div className="relative mt-3 overflow-x-auto">
                  <table className="data-table w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs text-fg-muted">
                        <th scope="col" className="px-5 py-3 text-left font-semibold">
                          Компани
                        </th>
                        {data.years.map((y) => (
                          <th
                            key={y}
                            scope="col"
                            className={`px-3 py-2 text-right font-semibold ${y === s.year ? 'text-accent' : ''}`}
                          >
                            {y}
                          </th>
                        ))}
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          Тасралтгүй
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          CAGR 5ж
                        </th>
                        <th scope="col" className="px-5 py-3 text-right font-semibold">
                          Оноо
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.map((c) => (
                        <tr
                          key={c.ticker}
                          className="border-b border-border last:border-0 hover:bg-surface-hover"
                        >
                          <th scope="row" className="px-5 py-3 text-left font-normal">
                            <a
                              href={`${basePath}/stocks/${c.ticker}/`}
                              className="flex items-center gap-2 font-bold hover:text-accent"
                            >
                              <span
                                aria-hidden="true"
                                className="size-2 rounded-full"
                                style={{ background: colorOf(c.ticker) }}
                              />
                              {c.ticker}
                            </a>
                            <span className="block max-w-44 truncate text-xs text-fg-muted">
                              {c.name}
                            </span>
                          </th>
                          {c.dps.map((v, i) => (
                            <td
                              key={i}
                              className={`px-3 py-2 text-right align-top ${data.years[i] === s.year ? 'bg-accent-soft/40' : ''}`}
                            >
                              <span className="num block font-semibold">
                                {v === null ? '—' : formatNumber(v, { max: 2 })}
                              </span>
                              {i > 0 && v !== null && (
                                <span className="text-xs">
                                  <Delta
                                    value={changeVs(v, c.dps[i - 1] ?? null, false)}
                                    points={false}
                                    higherIsBetter={true}
                                  />
                                </span>
                              )}
                            </td>
                          ))}
                          <td className="num px-3 py-2 text-right">{c.streak} жил</td>
                          <td
                            className={`num px-3 py-2 text-right ${c.cagr5 !== null && c.cagr5 < 0 ? 'text-down' : ''}`}
                          >
                            {formatPercent(c.cagr5, { digits: 1, signed: true })}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <ScoreBar score={c.score} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="px-5 py-4 text-xs text-fg-muted">
                  DPS = тухайн тайлант жилийн хагас жил + бүтэн жилийн нийлбэр. Засварласан
                  шийдвэрийн хамгийн сүүлийнхийг авсан. Оноо: тасралтгүй жил 40%, DPS CAGR 30%,
                  payout 30% (энэ хүснэгтэд payout-ийг тооцоогүй). Таамаг DPS-т эх сурвалж байхгүй
                  тул оруулаагүй. Эх сурвалж: mse.mn (бодит).
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
