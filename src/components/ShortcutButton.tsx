import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

interface ShortcutButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  shortcut?: string;
  active?: boolean;
  primary?: boolean;
  tooltipPosition?: 'top' | 'bottom';
  children: ReactNode;
}

/**
 * Slim neon-outlined button with an exact 500ms hover delay tooltip
 * displaying the action label and its keyboard shortcut.
 */
export function ShortcutButton({
  label,
  shortcut,
  active = false,
  primary = false,
  tooltipPosition = 'top',
  className = '',
  onMouseEnter,
  onMouseLeave,
  children,
  ...rest
}: ShortcutButtonProps) {
  const [showTip, setShowTip] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleEnter = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseEnter?.(e);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setShowTip(true), 500);
  };

  const handleLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseLeave?.(e);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setShowTip(false);
  };

  const styleClass = primary
    ? 'neon-btn-primary'
    : active
      ? 'neon-btn neon-btn-active text-sky-700 dark:text-sky-200'
      : 'neon-btn bg-white/70 dark:bg-slate-900/60 text-slate-800 dark:text-slate-100 hover:bg-sky-50/80 dark:hover:bg-sky-950/50';

  const posClass =
    tooltipPosition === 'bottom'
      ? 'top-full mt-2 left-1/2 -translate-x-1/2'
      : 'bottom-full mb-2.5 left-1/2 -translate-x-1/2';

  return (
    <div className="relative inline-flex shrink-0">
      <button
        type="button"
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        aria-label={shortcut ? `${label} (${shortcut})` : label}
        className={`inline-flex items-center justify-center rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${styleClass} ${className}`}
        {...rest}
      >
        {children}
      </button>

      {showTip && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute z-50 ${posClass} glass-dock px-2.5 py-1 rounded-md flex items-center gap-2 text-[11px] font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap`}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-800 dark:text-sky-200">
              {shortcut}
            </kbd>
          )}
        </div>
      )}
    </div>
  );
}
