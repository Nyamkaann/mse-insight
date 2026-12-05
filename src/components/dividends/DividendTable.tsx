import { useMemo, useState } from 'react';
import type { CompanyDividendStats } from '@/lib/dividend-stats';
import { formatMNT, formatPercent } from '@/lib/format';
import { InfoTip } from '@/components/ui/Tooltip';

type SortKey = 'score' | 'streak' | 'cagr5' | 'latestDps' | 'yield' | 'lastAnnounced';
const COLS: Array<{ key: SortKey; label: string; tip: string }> = [
  {
    key: 'score',
    label: 'Тогтвортой байдал',
    tip: 'Оноо 0–100: тасралтгүй жил 40%, DPS-ийн CAGR 30%, payout-ийн тогтвортой байдал 30% (өгөгдөлгүй бол жинг бусдад тараана)',
  },
  {
    key: 'streak',
    label: 'Тасралтгүй',
    tip: 'Хамгийн сүүлийн тараасан жилээс ухраад тасралтгүй тараасан жилийн тоо',
  },
  { key: 'cagr5', label: 'DPS CAGR 5ж', tip: 'Сүүлийн 5 жилийн DPS-ийн жилийн дундаж өсөлт' },
  {
    key: 'latestDps',
    label: 'Сүүлийн жилийн DPS',
    tip: 'Сүүлийн тайлант жилийн нийт DPS (хагас жил + бүтэн жил)',
  },
  { key: 'yield', label: 'Өгөөж (12с)', tip: 'Сүүлийн 12 сард зарласан DPS ÷ одоогийн ханш' },
  { key: 'lastAnnounced', label: 'Сүүлд зарласан', tip: 'mse.mn-д нийтлэгдсэн огноо' },
];

function Spark({ history }: { history: Array<[number, number]> }) {
  if (history.length < 2) return <span className="text-xs text-fg-muted">—</span>;
  const max = Math.max(...history.map(([, v]) => v));
  const w = 72;
  const h = 22;
  const bw = w / history.length;
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`DPS түүх: ${history.map(([y, v]) => `${y} ${v}`).join(', ')}`}
    >
      {history.map(([y, v], i) => (
        <rect
          key={y}
          x={i * bw + 1}
          y={h - (v / max) * h}
          width={bw - 2}
          height={(v / max) * h}
          rx="1"
          fill={i === history.length - 1 ? 'var(--accent)' : 'var(--brand-400)'}
          opacity={i === history.length - 1 ? 1 : 0.5}
        />
      ))}
    </svg>
  );
}

function ScoreBar({ score }: { score: number }) {
  const tone = score >= 70 ? 'var(--up)' : score >= 40 ? 'var(--accent)' : 'var(--warn)';
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-strong"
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

export default function DividendTable({
  rows,
  basePath,
}: {
  rows: CompanyDividendStats[];
  basePath: string;
}) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'score', desc: true });
  const [q, setQ] = useState('');
  const yieldSample = rows.some((r) => r.yieldIsSample);

  const data = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = rows.filter(
      (r) =>
        !needle ||
        r.ticker.toLowerCase().includes(needle) ||
        r.company.toLowerCase().includes(needle),
    );
    return [...filtered].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : (x as number) - (y as number);
      return sort.desc ? -c : c;
    });
  }, [rows, sort, q]);

  const header = (c: (typeof COLS)[number]) => {
    const active = sort.key === c.key;
    return (
      <th
        key={c.key}
        scope="col"
        aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined}
        className="px-3 py-2.5 text-right text-xs font-semibold text-fg-muted"
      >
        <span className="inline-flex items-center gap-1">
          <button
            type="button"
            className="hover:text-fg"
            onClick={() => setSort({ key: c.key, desc: active ? !sort.desc : true })}
          >
            {c.label} <span aria-hidden="true">{active ? (sort.desc ? '▼' : '▲') : ''}</span>
          </button>
          <InfoTip label={`${c.label}: тайлбар`} content={c.tip} />
        </span>
      </th>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="w-full max-w-xs">
          <span className="sr-only">Компани хайх</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Тикер эсвэл нэр"
            className="glass-flat w-full rounded-xl px-3 py-2 text-sm placeholder:text-fg-muted"
          />
        </label>
        <p className="text-sm text-fg-muted">
          <span className="num font-semibold text-fg">{data.length}</span> компани
          {yieldSample && (
            <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">
              Өгөөж: бодит ханш холбогдсоны дараа
            </span>
          )}
        </p>
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="px-3 py-2.5 text-left text-xs font-semibold text-fg-muted">
                Компани
              </th>
              <th scope="col" className="px-3 py-2.5 text-left text-xs font-semibold text-fg-muted">
                DPS түүх
              </th>
              {COLS.map(header)}
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr
                key={r.ticker}
                className="border-b border-border last:border-0 hover:bg-surface-hover"
              >
                <td className="px-3 py-2.5">
                  <a
                    href={`${basePath}/stocks/${r.ticker}`}
                    className="font-semibold hover:text-accent"
                  >
                    {r.ticker}
                  </a>
                  <span className="block max-w-48 truncate text-xs text-fg-muted">{r.company}</span>
                </td>
                <td className="px-3 py-2.5">
                  <Spark history={r.history} />
                </td>
                <td className="px-3 py-2.5 text-right">
                  <ScoreBar score={r.score} />
                </td>
                <td className="num px-3 py-2.5 text-right">{r.streak} жил</td>
                <td
                  className={`num px-3 py-2.5 text-right ${r.cagr5 !== null && r.cagr5 < 0 ? 'text-down' : ''}`}
                >
                  {formatPercent(r.cagr5, { digits: 1, signed: true })}
                </td>
                <td className="num px-3 py-2.5 text-right font-semibold">
                  {formatMNT(r.latestDps, { max: 2 })}{' '}
                  <span className="text-xs font-normal text-fg-muted">{r.latestYear}</span>
                </td>
                <td className="num px-3 py-2.5 text-right">
                  {r.yieldIsSample ? (
                    <span
                      className="text-fg-muted"
                      title="Ханш жишээ өгөгдөл тул өгөөжийг тооцоогүй"
                    >
                      —
                    </span>
                  ) : (
                    formatPercent(r.yield, { digits: 1 })
                  )}
                </td>
                <td className="num px-3 py-2.5 text-right text-fg-muted">
                  <a href={r.lastSourceUrl} rel="noopener" className="hover:underline">
                    {r.lastAnnounced}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {data.map((r) => (
          <li key={r.ticker} className="glass-flat rounded-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <a href={`${basePath}/stocks/${r.ticker}`} className="min-w-0">
                <p className="font-semibold">{r.ticker}</p>
                <p className="truncate text-xs text-fg-muted">{r.company}</p>
              </a>
              <ScoreBar score={r.score} />
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-fg-muted">DPS {r.latestYear}</dt>
                <dd className="num font-medium">{formatMNT(r.latestDps, { max: 2 })}</dd>
              </div>
              <div>
                <dt className="text-fg-muted">Тасралтгүй</dt>
                <dd className="num font-medium">{r.streak} жил</dd>
              </div>
              <div>
                <dt className="text-fg-muted">CAGR 5ж</dt>
                <dd className="num font-medium">
                  {formatPercent(r.cagr5, { digits: 1, signed: true })}
                </dd>
              </div>
            </dl>
            <div className="mt-2">
              <Spark history={r.history} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
