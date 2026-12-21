import { useState } from 'react';
import { Check, Copy, ExternalLink, Volume2, X } from 'lucide-react';
import { playStartupChime } from '../lib/sound';

export const DEVELOPER_INFO = {
  name: 'Kajol Sardar + Ai',
  whatsappDisplay: '+8801787850840',
  whatsappUrl: 'https://wa.me/8801787850840',
  facebookUrl: 'https://www.facebook.com/share/1MTYo87sVg/',
  tiktokId: 'kajol_sardar',
  tiktokUrl: 'https://www.tiktok.com/@kajol_sardar',
};

interface AboutModalProps {
  onClose: () => void;
}

export function AboutModal({ onClose }: AboutModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const rows = [
    {
      key: 'developer',
      label: 'App Developer',
      value: DEVELOPER_INFO.name,
      href: null,
    },
    {
      key: 'whatsapp',
      label: 'Contact · WhatsApp',
      value: DEVELOPER_INFO.whatsappDisplay,
      href: DEVELOPER_INFO.whatsappUrl,
    },
    {
      key: 'facebook',
      label: 'Facebook',
      value: DEVELOPER_INFO.facebookUrl,
      href: DEVELOPER_INFO.facebookUrl,
    },
    {
      key: 'tiktok',
      label: 'TikTok User ID',
      value: DEVELOPER_INFO.tiktokId,
      href: DEVELOPER_INFO.tiktokUrl,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md glass-dock rounded-2xl p-5 space-y-4 text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/app-logo.png"
              alt="FolioReader Book and Monitor logo"
              className="w-11 h-11 rounded-xl shrink-0 object-cover border border-sky-400/50"
            />
            <div>
              <h2 className="text-base font-semibold tracking-tight">About FolioReader</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Study PDF &amp; Ebook Reader · Read-Only
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="neon-btn p-1.5 rounded-lg cursor-pointer"
            aria-label="Close About"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {rows.map((row) => (
            <div
              key={row.key}
              className="p-3 rounded-xl bg-white/55 dark:bg-slate-900/55 border border-sky-400/25 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {row.label}
                </div>
                <div className="text-xs font-mono text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {row.value}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => copyValue(row.key, row.value)}
                  className="neon-btn px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  title="Copy"
                >
                  {copiedKey === row.key ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
                {row.href && (
                  <a
                    href={row.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="neon-btn px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1"
                    title="Open link"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-sky-400/20">
          <button
            type="button"
            onClick={() => playStartupChime()}
            className="neon-btn px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Play Startup Chime
          </button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            Shortcut: A
          </span>
        </div>
      </div>
    </div>
  );
}

interface StartupAboutPopupProps {
  onOpenAbout: () => void;
}

export function StartupAboutPopup({ onOpenAbout }: StartupAboutPopupProps) {
  return (
    <button
      type="button"
      onClick={onOpenAbout}
      className="startup-about-popup fixed top-3 left-1/2 z-[60] glass-dock px-3.5 py-2 rounded-xl flex items-center gap-2.5 text-left cursor-pointer"
    >
      <img
        src="/app-logo.png"
        alt="FolioReader logo"
        className="w-7 h-7 rounded-lg shrink-0 object-cover border border-sky-400/50"
      />
      <div className="leading-tight">
        <div className="text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
          Developer: {DEVELOPER_INFO.name}
        </div>
        <div className="text-[10.5px] text-slate-600 dark:text-slate-300 font-mono whitespace-nowrap">
          WhatsApp {DEVELOPER_INFO.whatsappDisplay} · TikTok @{DEVELOPER_INFO.tiktokId}
        </div>
      </div>
    </button>
  );
}
