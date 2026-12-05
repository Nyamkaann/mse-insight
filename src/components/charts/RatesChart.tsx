import { useEffect, useRef } from 'react';
import {
  ColorType,
  createChart,
  LineSeries,
  LineStyle,
  type UTCTimestamp,
} from 'lightweight-charts';
import { mnTickMark, onThemeChange, readChartTheme } from './chart-theme';

export interface RateSeries {
  id: string;
  label: string;
  color: string;
  /** Жишээ өгөгдөлд суурилсан бол тасархай шугамаар */
  dashed?: boolean;
  points: Array<{ month: string; value: number }>;
}

const ts = (month: string) => (Date.parse(`${month}-01T00:00:00Z`) / 1000) as UTCTimestamp;

/** Ногдол ашгийн өгөөжийг хүү, инфляцитай харьцуулах (сар бүр, %) */
export default function RatesChart({ series }: { series: RateSeries[] }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const t = readChartTheme();
    const chart = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: t.muted,
        fontFamily: t.font,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: t.grid } },
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: mnTickMark,
      },
      localization: { locale: 'mn-MN', priceFormatter: (p: number) => `${(p * 100).toFixed(1)}%` },
    });
    for (const s of series) {
      const line = chart.addSeries(LineSeries, {
        color: s.color,
        lineWidth: 2,
        lineStyle: s.dashed ? LineStyle.Dashed : LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: true,
        title: s.label,
      });
      line.setData(s.points.map((p) => ({ time: ts(p.month), value: p.value })));
    }
    chart.timeScale().fitContent();
    const stop = onThemeChange(() => {
      const n = readChartTheme();
      chart.applyOptions({
        layout: { textColor: n.muted },
        grid: { horzLines: { color: n.grid } },
      });
    });
    return () => {
      stop();
      chart.remove();
    };
  }, [series]);

  return (
    <div className="space-y-2">
      <div
        ref={el}
        className="h-72 w-full"
        role="group"
        aria-label={`Хүү, инфляци, ногдол ашгийн өгөөжийн харьцуулалт: ${series.map((s) => `${s.label} ${s.points.at(-1) ? `${(s.points.at(-1)!.value * 100).toFixed(1)}%` : '—'}`).join(', ')}`}
      />
      <ul className="flex flex-wrap gap-4 text-xs text-fg-muted">
        {series.map((s) => (
          <li key={s.id} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-0.5 w-5"
              style={{
                background: s.dashed
                  ? `repeating-linear-gradient(90deg, ${s.color} 0 4px, transparent 4px 7px)`
                  : s.color,
              }}
            />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
