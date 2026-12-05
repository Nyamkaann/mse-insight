import { useMemo, useState } from 'react';
import {
  allocateShares,
  buildPortfolio,
  type Candidate,
  type Constraints,
} from '@/lib/core/portfolio';
import { FACTOR_LABEL, type Factor, type FactorWeights } from '@/lib/core/scoring';
import type { LiquidityThresholds } from '@/lib/core/metrics';
import { abbreviateMNT, formatMNT, formatNumber, formatPercent } from '@/lib/format';
import SegmentedControl from '@/components/ui/SegmentedControl';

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

const PRESETS = [5_000_000, 10_000_000, 50_000_000, 100_000_000];
const SECTOR_COLORS = [
  '#1565c8',
  '#0f9d8a',
  '#d9822b',
  '#8a63d2',
  '#d6457a',
  '#5b9be6',
  '#2e7d4f',
  '#9c6b2f',
];

export default function PortfolioBuilder({
  candidates,
  sectors,
  profiles,
  constraints,
  basePath,
  sample,
}: Props) {
  const [profileId, setProfileId] = useState<ProfileOption['id']>('moderate');
  const [amountText, setAmountText] = useState('10000000');
  const [excluded, setExcluded] = useState<string[]>([]);
  const profile = profiles.find((p) => p.id === profileId)!;
  const amount = Math.max(0, Number(amountText.replace(/\D/g, '')) || 0);

  const result = useMemo(
    () =>
      buildPortfolio(candidates, {
        weights: profile.weights,
        liquidity: profile.liquidity,
        constraints,
        excludeSectors: excluded,
      }),
    [candidates, profile, constraints, excluded],
  );
  const prices = useMemo(
    () => Object.fromEntries(candidates.filter((c) => c.price).map((c) => [c.ticker, c.price!])),
    [candidates],
  );
  const { allocations, cash } = useMemo(
    () => allocateShares(result.picks, prices, amount),
    [result.picks, prices, amount],
  );
  const invested = amount - cash;
  const byTicker = new Map(candidates.map((c) => [c.ticker, c]));

  const sectorWeights = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of result.picks) m.set(p.sector, (m.get(p.sector) ?? 0) + p.weight);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [result.picks]);

  return (
    <div className="space-y-6">
      {/* Оролт */}
      <section
        className="glass grid gap-5 rounded-2xl p-4 sm:p-5 lg:grid-cols-3"
        aria-label="Багцын тохиргоо"
      >
        <div className="space-y-2">
          <p className="lbl">Эрсдэлийн профайл</p>
          <SegmentedControl
            label="Эрсдэлийн профайл"
            options={profiles.map((p) => ({ value: p.id, label: p.label }))}
            value={profileId}
            onChange={setProfileId}
          />
          <p className="text-sm text-fg-muted">{profile.description}</p>
          <ul className="flex flex-wrap gap-1.5 text-xs">
            {(Object.keys(profile.weights) as Factor[]).map((f) => (
              <li key={f} className="rounded-full bg-surface-strong px-2 py-0.5 text-fg-muted">
                {FACTOR_LABEL[f].split(' (')[0]}{' '}
                <span className="num font-semibold text-fg">
                  {Math.round(profile.weights[f] * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2">
          <label htmlFor="amount" className="lbl block">
            Хөрөнгө оруулах дүн (₮)
          </label>
          <input
            id="amount"
            inputMode="numeric"
            value={formatNumber(amount, { max: 0 })}
            onChange={(e) => setAmountText(e.target.value)}
            className="glass-flat num w-full rounded-xl px-3 py-2 text-lg font-semibold"
          />
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setAmountText(String(p))}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${amount === p ? 'border-transparent bg-accent text-accent-fg' : 'border-border text-fg-muted hover:text-fg'}`}
              >
                {abbreviateMNT(p, 0)}
              </button>
            ))}
          </div>
          <p className="text-xs text-fg-muted">
            Хөрвөх чадварын босго: өдрийн дундаж арилжаа ≥{' '}
            {abbreviateMNT(profile.liquidity.minAvgValue30, 0)}, арилжаа хийгдсэн өдөр ≥{' '}
            {formatPercent(profile.liquidity.minTradedDaysPct90, { digits: 0 })}
          </p>
        </div>
        <div className="space-y-2">
          <p className="lbl">Хасах салбар</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Хасах салбар">
            {sectors.map((s) => {
              const on = excluded.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setExcluded(on ? excluded.filter((x) => x !== s) : [...excluded, s])
                  }
                  className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-transparent bg-down-soft text-down line-through' : 'border-border text-fg-muted hover:text-fg'}`}
                >
                  {s}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-fg-muted">
            Хязгаарлалт: нэг хувьцаа ≤ {formatPercent(constraints.maxWeight, { digits: 0 })}, нэг
            салбар ≤ {formatPercent(constraints.maxSectorWeight, { digits: 0 })},{' '}
            {constraints.minStocks}–{constraints.maxStocks} хувьцаа
          </p>
        </div>
      </section>

      {result.warnings.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn"
        >
          {result.warnings.map((w) => (
            <p key={w}>⚠ {w}</p>
          ))}
        </div>
      )}

      {result.picks.length > 0 && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Хураангуй">
            {[
              ['Хувьцаа', `${result.picks.length}`],
              ['Худалдан авах дүн', formatMNT(invested, { max: 0 })],
              ['Үлдэгдэл бэлэн мөнгө', formatMNT(cash, { max: 0 })],
              ['Шалгуурт тэнцсэн', `${result.eligibleCount} / ${candidates.length}`],
            ].map(([k, v]) => (
              <div key={k} className="glass-flat rounded-xl p-3">
                <p className="text-xs text-fg-muted">{k}</p>
                <p className="num mt-1 text-lg font-semibold">{v}</p>
              </div>
            ))}
          </section>

          <section className="glass overflow-x-auto rounded-2xl" aria-labelledby="alloc-title">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
              <h2 id="alloc-title" className="text-base font-semibold">
                Загвар багц{' '}
                {sample && (
                  <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn">
                    жишээ өгөгдлөөр
                  </span>
                )}
              </h2>
            </div>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-fg-muted">
                  <th scope="col" className="px-4 py-2 text-left font-semibold sm:px-5">
                    Хувьцаа
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Оноо
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Жин
                  </th>
                  <th
                    scope="col"
                    className="hidden px-3 py-2 text-right font-semibold sm:table-cell"
                  >
                    Ханш
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Ширхэг
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Дүн
                  </th>
                  <th
                    scope="col"
                    className="hidden px-4 py-2 text-left font-semibold md:table-cell"
                  >
                    Яагаад сонгосон
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.picks.map((p) => {
                  const a = allocations.find((x) => x.ticker === p.ticker)!;
                  const c = byTicker.get(p.ticker)!;
                  return (
                    <tr key={p.ticker} className="border-b border-border align-top last:border-0">
                      <td className="px-4 py-2.5 sm:px-5">
                        <a
                          href={`${basePath}/stocks/${p.ticker}`}
                          className="font-semibold hover:text-accent"
                        >
                          {p.ticker}
                        </a>
                        <span className="block text-xs text-fg-muted">{p.sector}</span>
                      </td>
                      <td className="num px-3 py-2.5 text-right">
                        {formatNumber(p.score, { max: 0 })}
                      </td>
                      <td className="num px-3 py-2.5 text-right font-semibold">
                        {formatPercent(p.weight, { digits: 1 })}
                      </td>
                      <td className="num hidden px-3 py-2.5 text-right sm:table-cell">
                        {formatMNT(a.price, { max: a.price >= 100 ? 0 : 2 })}
                      </td>
                      <td className="num px-3 py-2.5 text-right">
                        {formatNumber(a.shares, { max: 0 })}
                      </td>
                      <td className="num px-3 py-2.5 text-right">{abbreviateMNT(a.amount)}</td>
                      <td className="hidden px-4 py-2.5 md:table-cell">
                        {p.reasons.length ? (
                          <ul className="flex flex-wrap gap-1">
                            {p.reasons.map((f) => (
                              <li
                                key={f}
                                className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent"
                              >
                                {FACTOR_LABEL[f].split(' (')[0]}{' '}
                                <span className="num font-semibold">
                                  {Math.round(c.factors[f])}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-xs text-fg-muted">
                            Тэнцвэртэй оноо (нэг ч factor 70-аас дээш биш)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-4 py-3 text-xs text-fg-muted sm:px-5">
              Оноо = профайлын жингээр нэгтгэсэн factor percentile (0–100). "Яагаад" баганад салбар
              доторх percentile нь ≥70 factor-ууд. Шимтгэл, татвар тооцоогүй.
            </p>
          </section>

          <section className="glass rounded-2xl p-4 sm:p-5" aria-labelledby="sector-title">
            <h2 id="sector-title" className="mb-3 text-base font-semibold">
              Салбарын бүтэц
            </h2>
            <div
              className="flex h-3 overflow-hidden rounded-full"
              role="img"
              aria-label={sectorWeights
                .map(([s, w]) => `${s} ${formatPercent(w, { digits: 0 })}`)
                .join(', ')}
            >
              {sectorWeights.map(([s, w], i) => (
                <span
                  key={s}
                  style={{
                    width: `${w * 100}%`,
                    background: SECTOR_COLORS[i % SECTOR_COLORS.length],
                  }}
                />
              ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {sectorWeights.map(([s, w], i) => (
                <li key={s} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-sm"
                    style={{ background: SECTOR_COLORS[i % SECTOR_COLORS.length] }}
                  />
                  {s} <span className="num font-semibold">{formatPercent(w, { digits: 0 })}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
