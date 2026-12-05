import { useState } from 'react';

export interface LineSeries {
  id: string;
  label: string;
  color: string;
  values: Array<number | null>;
}

interface Props {
  categories: string[];
  series: LineSeries[];
  format: (v: number) => string;
  /** Тодруулах ангилал (жишээ: "Одоо") */
  highlight?: string;
  label: string;
}

const W = 900;
const H = 380;
const PAD = { t: 16, r: 28, b: 36, l: 64 };

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) return [min];
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => min + step * i);
}

/** Ангиллын тэнхлэгтэй (жил) олон шугамын chart. Hover/focus дээр утга харуулна */
export default function MultiLineChart({ categories, series, format, highlight, label }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const lo = Math.min(0, ...all);
  const hi = Math.max(...all, lo + 1e-9);
  const max = hi + (hi - lo) * 0.08;
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(categories.length - 1, 1);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (max - lo)) * (H - PAD.t - PAD.b);
  const ticks = niceTicks(lo, max);

  return (
    <figure className="space-y-3">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          role="img"
          aria-label={label}
          onMouseLeave={() => setActive(null)}
        >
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
                {format(t)}
              </text>
            </g>
          ))}
          {categories.map((c, i) => (
            <g key={c}>
              <text
                x={x(i)}
                y={H - 10}
                textAnchor="middle"
                fontSize="13"
                fontWeight={c === highlight ? 700 : 500}
                fill={c === highlight ? 'var(--accent)' : 'var(--fg-muted)'}
              >
                {c}
              </text>
              {/* Hover бүс */}
              <rect
                x={x(i) - (W - PAD.l - PAD.r) / categories.length / 2}
                y={PAD.t}
                width={(W - PAD.l - PAD.r) / categories.length}
                height={H - PAD.t - PAD.b}
                fill="transparent"
                onMouseEnter={() => setActive(i)}
              />
            </g>
          ))}
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke="var(--border-strong)"
            />
          )}
          {highlight && categories.includes(highlight) && (
            <line
              x1={x(categories.indexOf(highlight))}
              x2={x(categories.indexOf(highlight))}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke="var(--border-strong)"
            />
          )}
          {series.map((s) => {
            let d = '';
            s.values.forEach((v, i) => {
              if (v === null) return;
              d += `${d && s.values[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
            });
            return (
              <g key={s.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {s.values.map((v, i) =>
                  v === null ? null : (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(v)}
                      r={categories[i] === highlight ? 6 : 4}
                      fill="var(--surface-solid)"
                      stroke={s.color}
                      strokeWidth={2.5}
                    >
                      <title>{`${s.label} · ${categories[i]}: ${format(v)}`}</title>
                    </circle>
                  ),
                )}
              </g>
            );
          })}
        </svg>
        {active !== null && (
          <div
            className="glass-overlay pointer-events-none absolute top-2 rounded-xl px-3 py-2 text-xs"
            style={{ left: `${Math.min(80, (x(active) / W) * 100)}%` }}
            role="status"
          >
            <p className="mb-1 font-semibold">{categories[active]}</p>
            {series.map((s) => (
              <p key={s.id} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ background: s.color }}
                />
                <span className="w-12">{s.label}</span>
                <span className="num font-semibold">
                  {s.values[active] === null ? '—' : format(s.values[active]!)}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
      <figcaption>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold">
          {series.map((s) => (
            <li key={s.id} className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-1 w-5 rounded-full"
                style={{ background: s.color }}
              />
              {s.label}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
