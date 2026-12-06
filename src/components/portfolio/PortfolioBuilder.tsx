import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  allocateShares,
  buildPortfolio,
  type Candidate,
  type Constraints,
} from '@/lib/core/portfolio';
import { FACTOR_LABEL, FACTORS, type Factor, type FactorWeights } from '@/lib/core/scoring';
import { median, type LiquidityThresholds } from '@/lib/core/metrics';
import { abbreviate, abbreviateMNT, formatMNT, formatNumber, formatPercent } from '@/lib/format';
import { chipClass, getInitialSearch, noopSubscribe } from '@/components/ui/dash';

export interface ProfileOption {
  id: 'conservative' | 'moderate' | 'aggressive';
  label: string;
  description: string;
  weights: FactorWeights;
  liquidity: LiquidityThresholds;
}

interface Props {
  candidates: Candidate[];
  sectors: string[];
  profiles: ProfileOption[];
  constraints: Constraints;
  basePath: string;
  sample: boolean;
}

interface State {
  profile: ProfileOption['id'];
  amount: number;
  excluded: string[];
}

const PRESETS = [5_000_000, 10_000_000, 50_000_000, 100_000_000];
const SECTOR_COLORS = [
  'var(--series-1)',
  'var(--series-4)',
  'var(--series-5)',
  'var(--series-3)',
  'var(--series-2)',
  '#8a63d2',
  '#d6457a',
  '#5b9be6',
];
const short = (f: Factor) => FACTOR_LABEL[f].split(' (')[0]!;

function readState(search: string, sectors: string[]): State {
  const p = new URLSearchParams(search);
  const profile =
    (['conservative', 'moderate', 'aggressive'] as const).find((x) => x === p.get('p')) ??
    'moderate';
  const amount = Number(p.get('a'));
  return {
    profile,
    amount: Number.isFinite(amount) && amount > 0 ? Math.min(amount, 1e13) : 10_000_000,
    excluded: (p.get('x') ?? '').split(',').filter((x) => sectors.includes(x)),
  };
}

function writeState(s: State) {
  const p = new URLSearchParams();
  if (s.profile !== 'moderate') p.set('p', s.profile);
  if (s.amount !== 10_000_000) p.set('a', String(s.amount));
  if (s.excluded.length) p.set('x', s.excluded.join(','));
  const qs = p.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
}

export default function PortfolioBuilder(props: Props) {
  const search = useSyncExternalStore(noopSubscribe, getInitialSearch, () => '');
  return <Builder key={search} initial={readState(search, props.sectors)} {...props} />;
}

function Builder({
  candidates,
  sectors,
  profiles,
  constraints,
  basePath,
  sample,
  initial,
}: Props & { initial: State }) {
  const [s, setS] = useState<State>(initial);
  const set = <K extends keyof State>(k: K, v: State[K]) => setS((x) => ({ ...x, [k]: v }));
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    writeState(s);
  }, [s]);

  const profile = profiles.find((p) => p.id === s.profile)!;
  const result = useMemo(
    () =>
      buildPortfolio(candidates, {
        weights: profile.weights,
        liquidity: profile.liquidity,
        constraints,
        excludeSectors: s.excluded,
      }),
    [candidates, profile, constraints, s.excluded],
  );
  const prices = useMemo(
    () => Object.fromEntries(candidates.filter((c) => c.price).map((c) => [c.ticker, c.price!])),
    [candidates],
  );
  const { allocations, cash } = useMemo(
    () => allocateShares(result.picks, prices, s.amount),
    [result.picks, prices, s.amount],
  );
  const invested = s.amount - cash;
  const byTicker = new Map(candidates.map((c) => [c.ticker, c]));

  const sectorWeights = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of result.picks) m.set(p.sector, (m.get(p.sector) ?? 0) + p.weight);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [result.picks]);

  // Багцын жигнэсэн factor оноо vs бүх хувьцааны медиан
  const factorProfile = FACTORS.map((f) => ({
    f,
    portfolio: result.picks.reduce(
      (a, p) => a + p.weight * (byTicker.get(p.ticker)?.factors[f] ?? 0),
      0,
    ),
    market: median(candidates.map((c) => c.factors[f])) ?? 0,
    weight: profile.weights[f],
  }));

  const inputCls =
    'glass-flat w-full rounded-xl px-3 py-2.5 text-sm placeholder:text-fg-muted focus:border-[var(--accent)] focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 lg:pl-[324px]">
        <h1 className="mr-2 text-[22px] font-bold tracking-tight">Загвар багц</h1>
        <span className="glass-flat rounded-full px-4 py-1.5 text-sm font-bold">
          {profile.label}
        </span>
        <span className="glass-flat num rounded-full px-4 py-1.5 text-sm font-bold">
          {abbreviateMNT(s.amount)}
        </span>
        {sample && (
          <span className="rounded-full bg-warn-soft px-3 py-1 text-xs font-semibold text-warn">
            жишээ өгөгдлөөр
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside
          className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:self-start"
          aria-label="Багцын тохиргоо"
        >
          <section className="glass space-y-5 rounded-xl p-4">
            <div>
              <h2 className="lbl mb-3">Эрсдэлийн профайл</h2>
              <div
                role="radiogroup"
                aria-label="Эрсдэлийн профайл"
                className="grid gap-1.5 rounded-2xl bg-surface-strong p-1.5"
              >
                {profiles.map((p) => {
                  const on = s.profile === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set('profile', p.id)}
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${on ? 'bg-surface text-fg shadow-sm ring-1 ring-border' : 'text-fg-muted hover:text-fg'}`}
                    >
                      {p.label}
                      <span
                        aria-hidden="true"
                        className={`size-2 rounded-full ${on ? 'bg-accent' : 'bg-border-strong'}`}
                      />
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-sm text-fg-muted">{profile.description}</p>
              <ul className="mt-3 space-y-1.5">
                {FACTORS.map((f) => (
                  <li
                    key={f}
                    className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-xs"
                  >
                    <span className="text-fg-muted">{short(f)}</span>
                    <span
                      className="h-1.5 overflow-hidden rounded-full bg-surface-strong"
                      aria-hidden="true"
                    >
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{ width: `${profile.weights[f] * 250}%` }}
                      />
                    </span>
                    <span className="num text-right font-semibold">
                      {Math.round(profile.weights[f] * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-border pt-4">
              <label htmlFor="amount" className="lbl mb-2 block">
                Хөрөнгө оруулах дүн, ₮
              </label>
              <input
                id="amount"
                inputMode="numeric"
                value={formatNumber(s.amount, { max: 0 })}
                onChange={(e) =>
                  set(
                    'amount',
                    Math.max(0, Math.min(1e13, Number(e.target.value.replace(/\D/g, '')) || 0)),
                  )
                }
                className={`${inputCls} num text-base font-semibold`}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => set('amount', p)}
                    className={`${chipClass(s.amount === p)} !px-3 !py-1 !text-xs`}
                  >
                    {abbreviate(p, 0)}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <h2 className="lbl mb-3">Хасах салбар</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Хасах салбар">
                {sectors.map((x) => {
                  const on = s.excluded.includes(x);
                  return (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set('excluded', on ? s.excluded.filter((y) => y !== x) : [...s.excluded, x])
                      }
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${on ? 'bg-down-soft text-down line-through' : 'bg-surface-strong text-fg hover:bg-surface-hover'}`}
                    >
                      {x}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="glass rounded-xl p-4 text-sm">
            <h2 className="lbl mb-3">Хязгаарлалт</h2>
            <dl className="space-y-2">
              {[
                ['Нэг хувьцаа', `≤ ${formatPercent(constraints.maxWeight, { digits: 0 })}`],
                ['Нэг салбар', `≤ ${formatPercent(constraints.maxSectorWeight, { digits: 0 })}`],
                ['Хувьцааны тоо', `${constraints.minStocks}–${constraints.maxStocks}`],
                ['Өдрийн арилжаа', `≥ ${abbreviateMNT(profile.liquidity.minAvgValue30, 0)}`],
                [
                  'Арилжаа хийгдсэн өдөр',
                  `≥ ${formatPercent(profile.liquidity.minTradedDaysPct90, { digits: 0 })}`,
                ],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-fg-muted">{k}</dt>
                  <dd className="num font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>

        <div className="min-w-0 space-y-6">
          {result.warnings.length > 0 && (
            <div
              role="alert"
              className="space-y-1 rounded-[10px] border border-warn bg-warn-soft px-3 py-2.5 text-sm text-warn"
            >
              {result.warnings.map((w) => (
                <p key={w}>⚠ {w}</p>
              ))}
            </div>
          )}

          <section
            className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
            aria-label="Хураангуй"
          >
            {[
              ['Хувьцаа', `${result.picks.length}`, `${sectorWeights.length} салбар`],
              [
                'Худалдан авах дүн, ₮',
                abbreviate(invested),
                s.amount
                  ? formatPercent(invested / s.amount, { digits: 1 }) + ' хөрөнгө оруулсан'
                  : '—',
              ],
              ['Үлдэгдэл бэлэн мөнгө', formatMNT(cash, { max: 0 }), 'бүхэл ширхэгээс үлдсэн'],
              ['Шалгуурт тэнцсэн', `${result.eligibleCount}`, `${candidates.length} хувьцаанаас`],
            ].map(([k, v, note]) => (
              <div key={k} className="glass rounded-[10px] px-3 py-2.5">
                <p className="lbl">{k}</p>
                <p className="num mt-0.5 text-xl font-semibold whitespace-nowrap">{v}</p>
                <p className="mt-1 text-xs text-fg-muted sm:text-sm">{note}</p>
              </div>
            ))}
          </section>

          {result.picks.length > 0 && (
            <>
              <section className="glass overflow-hidden rounded-3xl" aria-labelledby="alloc-title">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
                  <h2 id="alloc-title" className="text-base font-semibold">
                    Загвар багц
                  </h2>
                  <span className="lbl">Оноо = профайлын жингээр нэгтгэсэн factor percentile</span>
                </div>
                <div className="relative mt-3 overflow-x-auto">
                  <table className="data-table w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs text-fg-muted">
                        <th scope="col" className="px-5 py-3 text-left font-semibold">
                          Хувьцаа
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          Оноо
                        </th>
                        <th scope="col" className="px-3 py-2 text-left font-semibold">
                          Жин
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          Ханш, ₮
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          Ширхэг
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          Дүн, ₮
                        </th>
                        <th scope="col" className="px-5 py-3 text-left font-semibold">
                          Яагаад сонгосон
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.picks.map((p) => {
                        const a = allocations.find((x) => x.ticker === p.ticker)!;
                        const c = byTicker.get(p.ticker)!;
                        return (
                          <tr
                            key={p.ticker}
                            className="border-b border-border align-middle last:border-0 hover:bg-surface-hover"
                          >
                            <th scope="row" className="px-5 py-3 text-left font-normal">
                              <a
                                href={`${basePath}/stocks/${p.ticker}/`}
                                className="font-bold hover:text-accent"
                              >
                                {p.ticker}
                              </a>
                              <span className="block text-xs text-fg-muted">{p.sector}</span>
                            </th>
                            <td className="num px-3 py-2 text-right font-semibold">
                              {formatNumber(p.score, { max: 0 })}
                            </td>
                            <td className="px-3 py-2">
                              <span className="flex items-center gap-2">
                                <span
                                  className="h-2 w-20 overflow-hidden rounded-full bg-surface-strong"
                                  aria-hidden="true"
                                >
                                  <span
                                    className="block h-full rounded-full bg-accent"
                                    style={{
                                      width: `${(p.weight / constraints.maxWeight) * 100}%`,
                                    }}
                                  />
                                </span>
                                <span className="num font-semibold">
                                  {formatPercent(p.weight, { digits: 1 })}
                                </span>
                              </span>
                            </td>
                            <td className="num px-3 py-2 text-right">
                              {formatNumber(a.price, { max: a.price >= 100 ? 0 : 2 })}
                            </td>
                            <td className="num px-3 py-2 text-right font-semibold">
                              {formatNumber(a.shares, { max: 0 })}
                            </td>
                            <td className="num px-3 py-2 text-right whitespace-nowrap">
                              {abbreviate(a.amount)}
                            </td>
                            <td className="px-5 py-3">
                              {p.reasons.length ? (
                                <ul className="flex flex-wrap gap-1">
                                  {p.reasons.map((f) => (
                                    <li
                                      key={f}
                                      className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-strong"
                                    >
                                      {short(f)}{' '}
                                      <span className="num">{Math.round(c.factors[f])}</span>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-xs text-fg-muted">
                                  Тэнцвэртэй (нэг ч factor ≥ 70 биш)
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="px-5 py-4 text-xs text-fg-muted">
                  "Яагаад" баганад салбар доторх percentile нь ≥ 70 factor-ууд. Жингийн зурвас нь
                  нэг хувьцааны дээд хязгаартай (
                  {formatPercent(constraints.maxWeight, { digits: 0 })}) харьцуулсан. Шимтгэл,
                  татвар тооцоогүй.
                </p>
              </section>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <section className="glass rounded-xl p-4" aria-labelledby="sector-title">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 id="sector-title" className="text-base font-semibold">
                      Салбарын бүтэц
                    </h2>
                    <span className="lbl">
                      ≤ {formatPercent(constraints.maxSectorWeight, { digits: 0 })} / салбар
                    </span>
                  </div>
                  <div
                    className="flex h-3 overflow-hidden rounded-full"
                    role="img"
                    aria-label={sectorWeights
                      .map(([x, w]) => `${x} ${formatPercent(w, { digits: 0 })}`)
                      .join(', ')}
                  >
                    {sectorWeights.map(([x, w], i) => (
                      <span
                        key={x}
                        style={{
                          width: `${w * 100}%`,
                          background: SECTOR_COLORS[i % SECTOR_COLORS.length],
                        }}
                      />
                    ))}
                  </div>
                  <ul className="mt-4 space-y-2 text-sm">
                    {sectorWeights.map(([x, w], i) => (
                      <li key={x} className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="size-3 rounded-sm"
                          style={{ background: SECTOR_COLORS[i % SECTOR_COLORS.length] }}
                        />
                        <span className="flex-1 font-semibold">{x}</span>
                        <span className="num font-semibold">{formatPercent(w, { digits: 1 })}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="glass rounded-xl p-4" aria-labelledby="factor-title">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 id="factor-title" className="text-base font-semibold">
                      Factor профайл
                    </h2>
                    <span className="lbl">Багц vs медиан хувьцаа</span>
                  </div>
                  <ul className="space-y-3">
                    {factorProfile.map(({ f, portfolio, market, weight }) => (
                      <li key={f} className="text-sm">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="font-semibold">
                            {short(f)}{' '}
                            <span className="text-xs font-normal text-fg-muted">
                              · жин {Math.round(weight * 100)}%
                            </span>
                          </span>
                          <span className="num text-xs">
                            <span className="font-bold">{Math.round(portfolio)}</span>
                            <span className="text-fg-muted"> / {Math.round(market)}</span>
                          </span>
                        </div>
                        <div
                          className="relative h-2.5 rounded-full bg-surface-strong"
                          role="img"
                          aria-label={`${short(f)}: багц ${Math.round(portfolio)}, медиан ${Math.round(market)}`}
                        >
                          <span
                            className="absolute inset-y-0 left-0 rounded-full bg-accent"
                            style={{ width: `${portfolio}%` }}
                          />
                          <span
                            className="absolute -top-1 h-4.5 w-0.5 rounded bg-fg"
                            style={{ left: `${market}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-xs text-fg-muted">
                    Зурвас: багцын жигнэсэн дундаж percentile (0–100) · босоо зураас: бүх хувьцааны
                    медиан.
                  </p>
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
