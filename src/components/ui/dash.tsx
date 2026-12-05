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
          ? 'text-accent'
          : 'text-warn';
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
  `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${on ? 'bg-accent text-accent-fg shadow-sm' : 'bg-surface-strong text-fg hover:bg-surface-hover'}`;
export const segClass = (on: boolean) =>
  `rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${on ? 'bg-surface-solid text-accent shadow-sm' : 'text-fg-muted hover:text-fg'}`;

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
