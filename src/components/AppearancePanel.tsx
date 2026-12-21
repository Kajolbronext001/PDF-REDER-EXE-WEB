import { RotateCcw, SunMoon } from 'lucide-react';
import type { AppearanceSettings, PdfColorMode, ToolbarConfig } from '../types/reader';
import { COLOR_MODE_META, DEFAULT_APPEARANCE } from '../lib/colorFilter';

interface AppearancePanelProps {
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  onToggleOriginalDark: () => void;
  toolbar: ToolbarConfig;
  onToolbarChange: (next: ToolbarConfig) => void;
}

const CUSTOM_PRESETS = [
  { name: 'Slate Night', bg: '#181C24', fg: '#E5E9F0', invert: false },
  { name: 'Warm Parchment', bg: '#F4ECD8', fg: '#2C241B', invert: false },
  { name: 'Soft Sage', bg: '#E6EFE6', fg: '#1D2920', invert: false },
  { name: 'High Contrast', bg: '#0E0F12', fg: '#FFFFFF', invert: true },
];

export function AppearancePanel({
  appearance,
  onChange,
  onToggleOriginalDark,
  toolbar,
  onToolbarChange,
}: AppearancePanelProps) {
  const update = (patch: Partial<AppearanceSettings>) => onChange({ ...appearance, ...patch });

  const setMode = (mode: PdfColorMode) => update({ mode });

  return (
    <aside className="w-[300px] shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] flex flex-col overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Reading Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Non-destructive pixel filters</p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_APPEARANCE })}
          title="Reset to Original"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Quick Original <-> Dark switch */}
        <button
          type="button"
          onClick={onToggleOriginalDark}
          className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <span className="flex items-center gap-2">
            <SunMoon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Toggle Original / Dark
          </span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">Ctrl+D</span>
        </button>

        {/* All 7 Color Modes */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 pb-1">Color Mode</div>
          {COLOR_MODE_META.map((m) => {
            const active = appearance.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium">{m.label}</span>
                  {active && <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300">Active</span>}
                </div>
                <p className="text-[11.5px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5">{m.shortDesc}</p>
              </button>
            );
          })}
        </div>

        {/* Intensity slider (all non-original modes) */}
        {appearance.mode !== 'original' && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">Filter Intensity</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {Math.round(appearance.intensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={appearance.intensity}
              onChange={(e) => update({ intensity: Number(e.target.value) })}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>
        )}

        {/* Eye Comfort temperature slider */}
        {appearance.mode === 'eyeComfort' && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">Warm Color Temperature</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {Math.round(appearance.warmth * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={appearance.warmth}
              onChange={(e) => update({ warmth: Number(e.target.value) })}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        )}

        {/* Custom Reading Mode controls */}
        {appearance.mode === 'custom' && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-200">Custom Mode Presets</div>
            <div className="grid grid-cols-2 gap-1.5">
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
                  className="px-2.5 py-1.5 rounded-md text-[11.5px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.name}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <span>Invert page pixels first</span>
              <input
                type="checkbox"
                checked={appearance.customInvertFirst}
                onChange={(e) => update({ customInvertFirst: e.target.checked })}
                className="accent-blue-600 rounded"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11.5px] text-slate-500 dark:text-slate-400">Background</span>
                <div className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1">
                  <input
                    type="color"
                    value={appearance.customBackgroundHex}
                    onChange={(e) => update({ customBackgroundHex: e.target.value })}
                    className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 uppercase">
                    {appearance.customBackgroundHex}
                  </span>
                </div>
              </label>
              <label className="block space-y-1">
                <span className="text-[11.5px] text-slate-500 dark:text-slate-400">Text Tint</span>
                <div className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1">
                  <input
                    type="color"
                    value={appearance.customForegroundHex}
                    onChange={(e) => update({ customForegroundHex: e.target.value })}
                    className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 uppercase">
                    {appearance.customForegroundHex}
                  </span>
                </div>
              </label>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 dark:text-slate-300">Brightness</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {Math.round(appearance.brightness * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.6}
                  step={0.02}
                  value={appearance.brightness}
                  onChange={(e) => update({ brightness: Number(e.target.value) })}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 dark:text-slate-300">Contrast</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {Math.round(appearance.contrast * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.02}
                  value={appearance.contrast}
                  onChange={(e) => update({ contrast: Number(e.target.value) })}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 dark:text-slate-300">Saturation</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {Math.round(appearance.saturation * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={appearance.saturation}
                  onChange={(e) => update({ saturation: Number(e.target.value) })}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* Toolbar Customization */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 pb-0.5">Customize Toolbar</div>
          {(
            [
              ['showZoom', 'Zoom & fit controls'],
              ['showAutoScroll', 'Auto-scroll controls'],
              ['showLayout', 'Single / Two-page toggle'],
              ['showBookmark', 'Bookmark button'],
              ['showSearch', 'Search button'],
              ['showFullscreen', 'Fullscreen button'],
            ] as Array<[keyof ToolbarConfig, string]>
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-0.5">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={toolbar[key]}
                onChange={(e) => onToolbarChange({ ...toolbar, [key]: e.target.checked })}
                className="accent-blue-600 rounded"
              />
            </label>
          ))}
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
          Read-only viewer: visual color modes alter display pixels only and never edit or overwrite the original PDF file.
        </p>
      </div>
    </aside>
  );
}
