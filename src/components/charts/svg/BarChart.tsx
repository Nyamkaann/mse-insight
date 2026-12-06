interface Props {
  items: Array<{ id: string; label: string; color: string; value: number | null }>;
  format: (v: number) => string;
  label: string;
  /** Харьцуулах лавлах шугам (жишээ: медиан) */
  reference?: { value: number; label: string } | null;
}

const W = 900;
const H = 340;
const PAD = { t: 28, r: 20, b: 40, l: 20 };

/** Сонгосон үеийн компани бүрийн баганан chart (сөрөг утгыг дэмжинэ) */
export default function BarChart({ items, format, label, reference }: Props) {
  const vals = items.map((i) => i.value ?? 0);
  const lo = Math.min(0, ...vals, reference?.value ?? 0);
  const hi = Math.max(0, ...vals, reference?.value ?? 0) || 1;
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const bw = (W - PAD.l - PAD.r) / Math.max(items.length, 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="var(--border-strong)" />
      {items.map((it, i) => {
        const v = it.value;
        const x = PAD.l + i * bw + bw * 0.22;
        const w = bw * 0.56;
        return (
          <g key={it.id}>
            {v !== null && (
              <>
                <rect
                  x={x}
                  y={Math.min(y(v), y(0))}
                  width={w}
                  height={Math.max(2, Math.abs(y(v) - y(0)))}
                  rx="8"
                  fill={it.color}
                >
                  <title>{`${it.label}: ${format(v)}`}</title>
                </rect>
                <text
                  x={x + w / 2}
                  y={v >= 0 ? y(v) - 8 : y(v) + 18}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill="var(--fg)"
                >
                  {format(v)}
                </text>
              </>
            )}
            <text
              x={x + w / 2}
              y={H - 12}
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="var(--fg-muted)"
            >
              {it.label}
            </text>
          </g>
        );
      })}
      {reference && (
        <g>
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={y(reference.value)}
            y2={y(reference.value)}
            stroke="var(--fg-muted)"
            strokeDasharray="6 5"
          />
          <text
            x={W - PAD.r}
            y={y(reference.value) - 6}
            textAnchor="end"
            fontSize="12"
            fill="var(--fg-muted)"
          >
            {reference.label} {format(reference.value)}
          </text>
        </g>
      )}
    </svg>
  );
}
