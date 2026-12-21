import { RotateCcw, SunMoon, X } from 'lucide-react';
import type { AppearanceSettings, PdfColorMode, ToolbarConfig } from '../types/reader';
import { COLOR_MODE_META, DEFAULT_APPEARANCE } from '../lib/colorFilter';
import { ShortcutButton } from './ShortcutButton';

interface AppearancePanelProps {
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  onToggleOriginalDark: () => void;
  toolbar: ToolbarConfig;
  onToolbarChange: (next: ToolbarConfig) => void;
  onClose?: () => void;
}

const MODE_SHORTCUT: Record<PdfColorMode, string> = {
  original: '1',
  dark: 'D',
  fullInversion: 'I',
  sepia: '4',
  grayscale: '5',
  eyeComfort: 'E',
  custom: '7',
};

const CUSTOM_PRESETS = [
  { name: 'Slate', bg: '#181C24', fg: '#E5E9F0', invert: false },
  { name: 'Parchment', bg: '#F4ECD8', fg: '#2C241B', invert: false },
  { name: 'Sage', bg: '#E6EFE6', fg: '#1D2920', invert: false },
  { name: 'High', bg: '#0E0F12', fg: '#FFFFFF', invert: true },
];

export function AppearancePanel({
  appearance,
  onChange,
  onToggleOriginalDark,
  toolbar,
  onToolbarChange,
  onClose,
}: AppearancePanelProps) {
  const update = (patch: Partial<AppearanceSettings>) => onChange({ ...appearance, ...patch });

  return (
    <aside className="w-[248px] shrink-0 glass-panel border-y-0 border-r-0 flex flex-col overflow-hidden">
      <div className="px-3 py-2.5 border-b border-sky-400/20 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900 dark:text-white">Appearance</span>
        <div className="flex items-center gap-1">
          <ShortcutButton
            label="Reset Original"
            shortcut="1"
            tooltipPosition="bottom"
            onClick={() => onChange({ ...DEFAULT_APPEARANCE })}
            className="p-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </ShortcutButton>
          {onClose && (
            <ShortcutButton
              label="Close Panel"
              shortcut="C"
              tooltipPosition="bottom"
              onClick={onClose}
              className="p-1"
            >
              <X className="w-3.5 h-3.5" />
            </ShortcutButton>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3.5">
        <ShortcutButton
          label="Toggle Original / Dark"
          shortcut="D"
          tooltipPosition="bottom"
          onClick={onToggleOriginalDark}
          className="w-full py-1.5 px-2.5 text-[11.5px] font-medium justify-between"
        >
          <span className="inline-flex items-center gap-1.5">
            <SunMoon className="w-3.5 h-3.5 text-sky-500" />
            Original / Dark
          </span>
          <span className="font-mono text-[10px] opacity-75">D</span>
        </ShortcutButton>

        <div className="space-y-1">
          {COLOR_MODE_META.map((m) => {
            const active = appearance.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => update({ mode: m.id })}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  active
                    ? 'neon-btn-active text-sky-800 dark:text-sky-100'
                    : 'neon-btn bg-white/40 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span className="text-xs font-medium truncate">{m.label}</span>
                <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                  {MODE_SHORTCUT[m.id]}
                </kbd>
              </button>
            );
          })}
        </div>

        {appearance.mode !== 'original' && (
          <div className="pt-2.5 border-t border-sky-400/20 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600 dark:text-slate-300">Intensity</span>
              <span className="font-mono tabular-nums opacity-75">{Math.round(appearance.intensity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={appearance.intensity}
              onChange={(e) => update({ intensity: Number(e.target.value) })}
              className="w-full accent-sky-500 cursor-pointer h-1.5"
            />
          </div>
        )}

        {appearance.mode === 'eyeComfort' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600 dark:text-slate-300">Warmth</span>
              <span className="font-mono tabular-nums opacity-75">{Math.round(appearance.warmth * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={appearance.warmth}
              onChange={(e) => update({ warmth: Number(e.target.value) })}
              className="w-full accent-amber-500 cursor-pointer h-1.5"
            />
          </div>
        )}

        {appearance.mode === 'custom' && (
          <div className="pt-2 border-t border-sky-400/20 space-y-2.5">
            <div className="grid grid-cols-2 gap-1">
              {CUSTOM_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() =>
                    update({
                      customBackgroundHex: p.bg,
                      customForegroundHex: p.fg,
                      customInvertFirst: p.invert,
                    })
                  }
                  className="neon-btn px-2 py-1 rounded text-[11px] font-medium cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between text-[11px] cursor-pointer">
              <span>Invert first</span>
              <input
                type="checkbox"
                checked={appearance.customInvertFirst}
                onChange={(e) => update({ customInvertFirst: e.target.checked })}
                className="accent-sky-500"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-0.5 block">
                <span className="text-[10.5px] opacity-70">Background</span>
                <input
                  type="color"
                  value={appearance.customBackgroundHex}
                  onChange={(e) => update({ customBackgroundHex: e.target.value })}
                  className="w-full h-6 rounded border border-sky-400/40 bg-transparent cursor-pointer"
                />
              </label>
              <label className="space-y-0.5 block">
                <span className="text-[10.5px] opacity-70">Text Tint</span>
                <input
                  type="color"
                  value={appearance.customForegroundHex}
                  onChange={(e) => update({ customForegroundHex: e.target.value })}
                  className="w-full h-6 rounded border border-sky-400/40 bg-transparent cursor-pointer"
                />
              </label>
            </div>

            {(
              [
                ['brightness', 'Brightness', 0.5, 1.6],
                ['contrast', 'Contrast', 0.5, 1.8],
                ['saturation', 'Saturation', 0, 2],
              ] as const
            ).map(([k, label, min, max]) => (
              <div key={k} className="space-y-0.5">
                <div className="flex justify-between text-[10.5px]">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums opacity-70">{Math.round(appearance[k] * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={0.02}
                  value={appearance[k]}
                  onChange={(e) => update({ [k]: Number(e.target.value) })}
                  className="w-full accent-sky-500 cursor-pointer h-1"
                />
              </div>
            ))}
          </div>
        )}

        <div className="pt-2.5 border-t border-sky-400/20 space-y-1">
          <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 pb-0.5">
            Dock Controls
          </div>
          {(
            [
              ['showZoom', 'Zoom'],
              ['showAutoScroll', 'Auto-scroll'],
              ['showLayout', 'Two-page'],
              ['showBookmark', 'Bookmark'],
              ['showSearch', 'Search'],
              ['showFullscreen', 'Fullscreen'],
            ] as Array<[keyof ToolbarConfig, string]>
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between text-[11px] cursor-pointer py-0.5">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={toolbar[key]}
                onChange={(e) => onToolbarChange({ ...toolbar, [key]: e.target.checked })}
                className="accent-sky-500"
              />
            </label>
          ))}
        </div>
      </div>
    </aside>
  );
}
