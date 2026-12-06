import { useId, useRef, type KeyboardEvent } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  size?: 'sm' | 'md';
}

/** radiogroup маягийн сонголт (жишээ: 1с / 6с / 1ж). Сумтай товчоор шилжинэ. */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
}: Props<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const name = useId();

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (index + delta + options.length) % options.length;
    const opt = options[next];
    if (opt) {
      onChange(opt.value);
      refs.current[next]?.focus();
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex flex-wrap rounded-lg border border-border bg-surface-strong p-0.5"
      id={name}
    >
      {options.map((opt, i) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={[
              'inline-flex items-center justify-center rounded-md font-medium transition-colors',
              // утсан дээр ≥28px товших талбай (WCAG 2.5.8), sm+ дээр нягт хэвээр
              size === 'sm'
                ? 'min-h-7 px-2.5 py-0.5 text-xs sm:min-h-0'
                : 'min-h-8 px-2.5 py-1 text-[13px] sm:min-h-0',
              active
                ? 'bg-surface text-fg shadow-sm ring-1 ring-border'
                : 'text-fg-muted hover:text-fg',
            ].join(' ')}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
