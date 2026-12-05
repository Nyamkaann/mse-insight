import type { StockMetricsRow } from '@/lib/data/schemas';
import { formatMetric, METRIC_BY_KEY, metricSourceNote, type MetricKey } from '@/lib/metric-defs';
import { InfoTip } from '@/components/ui/Tooltip';

interface Props {
  row: StockMetricsRow;
  keys: MetricKey[];
}

/** Үзүүлэлт бүр: утга + tooltip (томьёо, тайлангийн үе, ханшийн огноо) */
export default function MetricGrid({ row, keys }: Props) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {keys.map((k) => {
        const def = METRIC_BY_KEY[k];
        const notes = metricSourceNote(def, row);
        const v = row[k];
        return (
          <div key={k} className="glass-flat rounded-xl p-3">
            <dt className="flex items-center gap-1.5 text-xs text-fg-muted">
              {def.label}
              <InfoTip
                label={`${def.label}: тайлбар`}
                content={
                  <>
                    <strong>{def.formula}</strong>
                    {notes.map((n) => (
                      <span key={n} className="block text-fg-muted">
                        {n}
                      </span>
                    ))}
                  </>
                }
              />
            </dt>
            <dd className="num mt-1 text-lg font-semibold">
              {k === 'pe' && row.negativeEarnings ? (
                <span className="text-base text-fg-muted">Алдагдалтай</span>
              ) : (
                formatMetric(v, def.format)
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
