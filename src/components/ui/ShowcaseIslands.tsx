import { useState } from 'react';
import SegmentedControl from './SegmentedControl';
import Tabs from './Tabs';
import Tooltip, { InfoTip } from './Tooltip';
import DataFreshness from './DataFreshness';

type Range = '1m' | '6m' | '1y' | '5y' | 'all';
const ranges = [
  { value: '1m', label: '1с' },
  { value: '6m', label: '6с' },
  { value: '1y', label: '1ж' },
  { value: '5y', label: '5ж' },
  { value: 'all', label: 'Бүгд' },
] as const;

/** /dev/ui хуудсанд interactive component-уудыг харуулах island */
export default function ShowcaseIslands({
  freshAsOf,
  staleAsOf,
}: {
  freshAsOf: string;
  staleAsOf: string;
}) {
  const [range, setRange] = useState<Range>('1y');
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="space-y-2 rounded-2xl border border-border px-4 py-3">
        <p className="lbl">SegmentedControl (сумтай товчоор шилжинэ)</p>
        <SegmentedControl label="Хугацаа" options={ranges} value={range} onChange={setRange} />
        <p className="text-xs text-fg-muted">
          Сонгосон: <span className="num text-fg">{range}</span>
        </p>
      </div>

      <div className="space-y-2 rounded-2xl border border-border px-4 py-3">
        <p className="lbl">Tooltip</p>
        <p className="flex items-center gap-2 text-sm">
          P/E <span className="num font-semibold">8.4</span>
          <InfoTip
            label="P/E тооцооллын тайлбар"
            content={
              <>
                <strong>P/E = Ханш ÷ EPS (TTM)</strong>
                <br />
                Ханш: 2026-12-05 хаалт
                <br />
                EPS: 2026 оны 1-р хагас жилийн тайлан
              </>
            }
          />
          <Tooltip content="Энгийн текстэн tooltip">
            <button
              type="button"
              className="bg-surface-solid rounded-full border border-border px-3 py-1 text-xs font-semibold"
            >
              Hover / Focus
            </button>
          </Tooltip>
        </p>
      </div>

      <div className="space-y-2 rounded-2xl border border-border px-4 py-3">
        <p className="lbl">DataFreshness</p>
        <div className="flex flex-col gap-1">
          <DataFreshness asOf={freshAsOf} />
          <DataFreshness asOf={staleAsOf} />
          <DataFreshness asOf={null} />
        </div>
      </div>

      <div className="space-y-2 rounded-2xl border border-border px-4 py-3">
        <p className="lbl">Tabs (← → Home End)</p>
        <Tabs
          label="Жишээ табууд"
          items={[
            { id: 'a', label: 'Тойм', content: <p className="text-sm">Тоймын агуулга</p> },
            { id: 'b', label: 'Санхүү', content: <p className="text-sm">Санхүүгийн агуулга</p> },
            {
              id: 'c',
              label: 'Ногдол ашиг',
              content: <p className="text-sm">Ногдол ашгийн агуулга</p>,
            },
          ]}
        />
      </div>
    </div>
  );
}
