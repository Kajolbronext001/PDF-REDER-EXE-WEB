import { useEffect, useRef } from 'react';
import type { AppearanceSettings } from '../types/reader';
import type { BookPageData } from '../lib/bookLoader';
import { applyPageColorFilter, getPaperBackdropHex } from '../lib/colorFilter';

interface BookPageViewProps {
  page: BookPageData;
  scale: number;
  appearance: AppearanceSettings;
  searchQuery?: string;
}

function getCssFilterForImages(s: AppearanceSettings): string {
  const k = Math.max(0, Math.min(1, s.intensity));
  switch (s.mode) {
    case 'fullInversion':
      return `invert(${k})`;
    case 'dark':
      return `invert(${k * 0.9}) hue-rotate(180deg) brightness(${1 - k * 0.08})`;
    case 'sepia':
      return `sepia(${k * 0.85}) contrast(0.96)`;
    case 'grayscale':
      return `grayscale(${k})`;
    case 'eyeComfort':
      return `sepia(${s.warmth * k * 0.35}) brightness(${1 - s.warmth * k * 0.04})`;
    case 'custom':
      return `${s.customInvertFirst ? `invert(${k}) ` : ''}brightness(${s.brightness}) contrast(${s.contrast}) saturate(${s.saturation})`;
    default:
      return 'none';
  }
}

function getBookTextColors(s: AppearanceSettings): { bg: string; fg: string; muted: string } {
  switch (s.mode) {
    case 'dark':
      return { bg: '#121418', fg: '#E4E7EC', muted: '#9CA3AF' };
    case 'fullInversion':
      return { bg: '#000000', fg: '#FFFFFF', muted: '#CBD5E1' };
    case 'sepia':
      return { bg: '#F2E7D0', fg: '#2C2217', muted: '#6C5944' };
    case 'grayscale':
      return { bg: '#F4F4F4', fg: '#1F1F1F', muted: '#595959' };
    case 'eyeComfort':
      return { bg: '#FAF0DC', fg: '#272119', muted: '#635646' };
    case 'custom':
      return {
        bg: s.customBackgroundHex,
        fg: s.customForegroundHex,
        muted: s.customForegroundHex,
      };
    default:
      return { bg: '#FFFFFF', fg: '#181C24', muted: '#525B6B' };
  }
}

function highlightText(text: string, query?: string) {
  if (!query || !query.trim()) return text;
  const q = query.trim();
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-amber-300/70 text-slate-950 rounded-[2px] px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

/** Pixel-level canvas renderer for CBZ scanned/comic book pages so all 7 filters match PDF rendering exactly */
function ScannedImageCanvas({
  url,
  scale,
  appearance,
  alt,
}: {
  url: string;
  scale: number;
  appearance: AppearanceSettings;
  alt: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawRef = useRef<ImageData | null>(null);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      const baseW = 720;
      const ratio = img.naturalHeight / (img.naturalWidth || 1);
      const w = Math.round(baseW * Math.min(2, Math.max(0.5, scale)));
      const h = Math.round(w * ratio);

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d', { willReadFrequently: true });
      if (!octx) return;
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, w, h);
      octx.drawImage(img, 0, 0, w, h);
      rawRef.current = octx.getImageData(0, 0, w, h);

      const c = canvasRef.current;
      if (c) {
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) {
          const out = ctx.createImageData(w, h);
          applyPageColorFilter(rawRef.current.data, out.data, appearance);
          ctx.putImageData(out, 0, 0);
        }
      }
    };
    img.src = url;
    return () => {
      active = false;
    };
  }, [url, scale, appearance]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={alt}
      className="block max-w-full h-auto shadow-md border border-slate-300/70 dark:border-slate-700/80"
      style={{ backgroundColor: getPaperBackdropHex(appearance) }}
    />
  );
}

export function BookPageView({ page, scale, appearance, searchQuery }: BookPageViewProps) {
  if (page.canvasImageUrl) {
    return (
      <ScannedImageCanvas
        url={page.canvasImageUrl}
        scale={scale}
        appearance={appearance}
        alt={page.title || `Page ${page.pageNumber}`}
      />
    );
  }

  const colors = getBookTextColors(appearance);
  const pageWidth = Math.round(640 * Math.max(0.75, Math.min(1.65, scale)));
  const fontSize = Math.round(15.5 * Math.max(0.8, Math.min(1.5, scale)));
  const imgFilter = getCssFilterForImages(appearance);

  return (
    <article
      className="shrink-0 shadow-md border border-slate-300/70 dark:border-slate-700/80 flex flex-col justify-between transition-colors"
      style={{
        width: `${pageWidth}px`,
        minHeight: `${Math.round(pageWidth * 1.3)}px`,
        padding: `${Math.round(48 * Math.min(1.3, scale))}px`,
        backgroundColor: colors.bg,
        color: colors.fg,
      }}
    >
      <div className="space-y-4">
        {page.blocks.map((block, idx) => {
          if (block.type === 'heading') {
            const sizeMul = block.level === 1 ? 1.65 : block.level === 2 ? 1.35 : 1.15;
            return (
              <h2
                key={idx}
                className="font-semibold tracking-tight leading-snug pt-2"
                style={{ fontSize: `${fontSize * sizeMul}px` }}
              >
                {highlightText(block.text, searchQuery)}
              </h2>
            );
          }

          if (block.type === 'quote') {
            return (
              <blockquote
                key={idx}
                className="px-4 py-2 rounded-md italic leading-relaxed"
                style={{
                  fontSize: `${fontSize * 0.96}px`,
                  color: colors.muted,
                  opacity: 0.92,
                }}
              >
                {highlightText(block.text, searchQuery)}
              </blockquote>
            );
          }

          if (block.type === 'divider') {
            return (
              <hr
                key={idx}
                className="my-4 opacity-20"
                style={{ borderColor: colors.fg }}
              />
            );
          }

          if (block.type === 'image') {
            return (
              <figure key={idx} className="my-4 flex justify-center">
                <img
                  src={block.src}
                  alt={block.alt}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[420px] rounded object-contain"
                  style={{ filter: imgFilter }}
                />
              </figure>
            );
          }

          return (
            <p
              key={idx}
              className="leading-[1.7] whitespace-pre-wrap"
              style={{ fontSize: `${fontSize}px` }}
            >
              {highlightText(block.text, searchQuery)}
            </p>
          );
        })}
      </div>

      <footer
        className="pt-8 mt-8 border-t text-xs font-mono tabular-nums flex items-center justify-between opacity-65"
        style={{ borderColor: colors.muted }}
      >
        <span className="truncate pr-4">{page.title || ''}</span>
        <span className="shrink-0">Page {page.pageNumber}</span>
      </footer>
    </article>
  );
}
