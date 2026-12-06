import { useId, useState, type ReactNode } from 'react';

interface Props {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom';
}

/**
 * Hover болон keyboard focus дээр гарна. Esc-ээр хаагдана.
 * Үзүүлэлтийн томьёо, эх сурвалж, огноог харуулахад ашиглана.
 */
export default function Tooltip({ content, children, side = 'top' }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <span aria-describedby={open ? id : undefined} className="inline-flex">
        {children}
      </span>
      <span
        role="tooltip"
        id={id}
        hidden={!open}
        className={[
          'glass-overlay pointer-events-none absolute left-1/2 z-50 w-max max-w-72 -translate-x-1/2 rounded-xl px-3 py-2 text-left text-xs leading-relaxed text-fg',
          side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
        ].join(' ')}
      >
        {content}
      </span>
    </span>
  );
}

/** "ⓘ" товч: зөвхөн keyboard-аар focus авах tooltip trigger */
export function InfoTip({
  content,
  label = 'Дэлгэрэнгүй',
}: {
  content: ReactNode;
  label?: string;
}) {
  return (
    <Tooltip content={content}>
      <button
        type="button"
        aria-label={label}
        className="relative inline-grid size-4 place-items-center rounded-full border border-border-strong text-[10px] leading-none text-fg-muted before:absolute before:-inset-1.5 before:content-[''] hover:text-fg"
      >
        i
      </button>
    </Tooltip>
  );
}
