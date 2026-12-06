/** Dashboard-уудын нийтлэг хэсгүүд: өөрчлөлтийн шошго, pill-ийн загвар, URL-ийн анхны query */

/** ▲/▼ = утгын чиглэл, өнгө = сайн (accent) / муу (warn) / чиглэлгүй (muted) */
export function Delta({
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
  if (Math.abs(value) < 5e-4)
    return (
      <span className="num font-semibold text-fg-muted">
        <span aria-hidden="true">●</span> <span>{points ? '0.0 п.п.' : '0%'}</span>
        <span className="sr-only">өөрчлөлтгүй</span>
        {suffix && <span className="font-medium"> · {suffix}</span>}
      </span>
    );
  const up = value > 0;
  const good = higherIsBetter === null ? null : up === higherIsBetter;
  const color =
    Math.abs(value) < 1e-9
      ? 'text-fg-muted'
      : good === null
        ? 'text-fg-muted'
        : good
          ? 'text-up'
          : 'text-down';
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

export const chipClass = (on: boolean) =>
  `rounded-full border px-3 py-1 text-[13px] transition-colors ${on ? 'border-accent bg-accent font-semibold text-accent-fg' : 'border-border bg-surface-strong text-fg hover:border-accent'}`;
export const segClass = (on: boolean) =>
  `rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors ${on ? 'bg-surface text-fg shadow-sm ring-1 ring-border' : 'text-fg-muted hover:text-fg'}`;

export const SERIES_VARS = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
];

/** Хуудас ачаалагдах үеийн query-г нэг удаа барина (useSyncExternalStore-д) */
let initialSearch: string | null = null;
export const getInitialSearch = () => (initialSearch ??= window.location.search);
export const noopSubscribe = () => () => {};
