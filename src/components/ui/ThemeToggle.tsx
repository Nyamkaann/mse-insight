import { useSyncExternalStore } from 'react';

type Theme = 'dark' | 'light';
const KEY = 'mse-theme';

function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** <html data-theme>-ийн өөрчлөлтийг (бусад tab, view transition) дагана */
function subscribe(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

export default function ThemeToggle() {
  const theme = useSyncExternalStore<Theme>(subscribe, getTheme, () => 'light');

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private mode */
    }
  }

  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? 'Цайвар горим руу шилжих' : 'Бараан горим руу шилжих'}
      aria-pressed={!isDark}
      className="glass-flat grid size-9 place-items-center rounded-lg text-fg-muted transition-colors hover:text-fg"
    >
      <span aria-hidden="true" className="text-base leading-none">
        {isDark ? '☾' : '☀'}
      </span>
    </button>
  );
}
