import { useEffect, useState } from 'react';
import { formatTimeULAT, isStale, relativeTimeMn, STALE_MINUTES } from '@/lib/time';

interface Props {
  asOf: string | null | undefined;
  /** Хуучирсан гэж үзэх минут */
  staleAfter?: number;
  /** Дэлгэрэнгүй текст: "Сүүлд шинэчлэгдсэн: 10:35 (3 мин өмнө)" */
  verbose?: boolean;
}

/** "Сүүлд шинэчлэгдсэн: HH:mm". 30 минутаас хуучирвал анхааруулна. 30 сек тутам дахин тооцно. */
export default function DataFreshness({ asOf, staleAfter = STALE_MINUTES, verbose = true }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!asOf) {
    return <span className="text-xs text-fg-muted">Шинэчлэгдсэн цаг тодорхойгүй</span>;
  }
  const stale = isStale(asOf, now, staleAfter);
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 text-xs',
        stale ? 'text-warn' : 'text-fg-muted',
      ].join(' ')}
      role={stale ? 'status' : undefined}
    >
      <span
        aria-hidden="true"
        className={['size-1.5 rounded-full', stale ? 'bg-warn' : 'bg-up'].join(' ')}
      />
      <span>
        {stale && <span className="font-medium">Хуучирсан өгөгдөл · </span>}
        Сүүлд шинэчлэгдсэн:{' '}
        <time dateTime={asOf} className="num">
          {formatTimeULAT(asOf)}
        </time>
        {verbose && <span> ({relativeTimeMn(asOf, now)})</span>}
      </span>
    </span>
  );
}
