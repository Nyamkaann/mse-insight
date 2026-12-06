import { useMemo, useState } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { formatNumber, formatPercent } from '@/lib/format';

type Range = '1m' | '6m' | '1y' | '5y';
const RANGES = [
  { value: '1m', label: '1с' },
  { value: '6m', label: '6с' },
  { value: '1y', label: '1ж' },
  { value: '5y', label: '5ж' },
] as const;
const MONTHS: Record<Range, number> = { '1m': 1, '6m': 6, '1y': 12, '5y': 60 };
const W = 720;
const H = 300;
const PAD = { t: 16, r: 12, b: 34, l: 64 };

/** Индексийн area chart (огноо = [YYYY-MM-DD, утга]). Hover дээр огноо, утга */
export default function IndexChart({
  points,
  name,
}: {
  points: Array<[string, number]>;
  name: string;
}) {
  const [range, setRange] = useState<Range>('1y');
  const [hover, setHover] = useState<number | null>(null);
  const visible = useMemo(() => {
    if (!points.length) return [];
    const from = new Date(`${points.at(-1)![0]}T00:00:00Z`);
    from.setUTCMonth(from.getUTCMonth() - MONTHS[range]);
    const f = from.toISOString().slice(0, 10);
    return points.filter(([d]) => d >= f);
  }, [points, range]);
  if (visible.length < 2)
    return <p className="py-16 text-center text-sm text-fg-muted">Индексийн өгөгдөл алга</p>;

  const vals = visible.map(([, v]) => v);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || 1;
  const min = lo - pad;
  const max = hi + pad;
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / (visible.length - 1);
  const y = (v: number) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);
  const line = visible
    .map(([, v], i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(visible.length - 1)},${H - PAD.b} L${x(0)},${H - PAD.b} Z`;
  const change = vals.at(-1)! / vals[0]! - 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => min + (max - min) * f);
  // Сарын эхний цэгүүд (x тэнхлэг)
  const xTicks: Array<[number, string]> = [];
  let lastKey = '';
  visible.forEach(([d], i) => {
    const key = range === '5y' ? d.slice(0, 4) : d.slice(0, 7);
    if (key !== lastKey) {
      lastKey = key;
      xTicks.push([i, range === '5y' ? d.slice(0, 4) : `${Number(d.slice(5, 7))}-р сар`]);
    }
  });
  const step = Math.ceil(xTicks.length / 6);
  const h = hover !== null ? visible[hover] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="num text-2xl font-bold">{formatNumber(vals.at(-1)!)}</p>
          <p className={`num text-sm font-semibold ${change >= 0 ? 'text-up' : 'text-down'}`}>
            <span aria-hidden="true">{change >= 0 ? '▲' : '▼'}</span>{' '}
            {formatPercent(change, { signed: true })} ·{' '}
            {RANGES.find((r) => r.value === range)!.label}
          </p>
        </div>
        <SegmentedControl label="Хугацаа" options={RANGES} value={range} onChange={setRange} />
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          role="img"
          aria-label={`${name}: ${visible[0]![0]}–${visible.at(-1)![0]}, ${formatNumber(vals[0]!)} → ${formatNumber(vals.at(-1)!)} (${formatPercent(change, { signed: true })})`}
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (visible.length - 1));
            setHover(Math.max(0, Math.min(visible.length - 1, i)));
          }}
        >
          <defs>
            <linearGradient id="idx-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--border)"
                strokeDasharray="3 5"
              />
              <text
                x={PAD.l - 10}
                y={y(t) + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--fg-muted)"
              >
                {formatNumber(t, { max: 0 })}
              </text>
            </g>
          ))}
          {xTicks
            .filter((_, k) => k % step === 0)
            .map(([i, l]) => {
              // Захын шошгыг тайрахгүйн тулд ирмэг рүү зэрэгцүүлнэ
              const px = x(i);
              const anchor = px > W - PAD.r - 30 ? 'end' : px < PAD.l + 30 ? 'start' : 'middle';
              return (
                <text
                  key={i}
                  x={anchor === 'end' ? W - PAD.r : px}
                  y={H - 8}
                  textAnchor={anchor}
                  fontSize="12"
                  fill="var(--fg-muted)"
                >
                  {l}
                </text>
              );
            })}
          <path d={area} fill="url(#idx-fill)" />
          <path
            d={line}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {h && hover !== null && (
            <g>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.t}
                y2={H - PAD.b}
                stroke="var(--border-strong)"
              />
              <circle
                cx={x(hover)}
                cy={y(h[1])}
                r="5"
                fill="var(--surface-solid)"
                stroke="var(--accent)"
                strokeWidth="2.5"
              />
            </g>
          )}
        </svg>
        {h && hover !== null && (
          <div
            className="glass-overlay pointer-events-none absolute top-2 rounded-lg px-3 py-2 text-xs"
            style={{ left: `${Math.min(78, (x(hover) / W) * 100)}%` }}
            role="status"
          >
            <p className="num font-semibold">{h[0]}</p>
            <p className="num">{formatNumber(h[1])}</p>
          </div>
        )}
      </div>
    </div>
  );
}
