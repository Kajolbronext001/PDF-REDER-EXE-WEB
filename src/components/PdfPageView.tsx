import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { AppearanceSettings, SearchRect } from '../types/reader';
import { applyPageColorFilter, getPaperBackdropHex } from '../lib/colorFilter';

interface PdfPageViewProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  appearance: AppearanceSettings;
  highlightRects: SearchRect[];
  isActiveSearchPage: boolean;
  onPageTextExtracted?: (pageNumber: number, text: string) => void;
}

interface PositionedTextItem {
  str: string;
  left: number;
  top: number;
  fontSize: number;
  scaleX: number;
}

export function PdfPageView({
  pdfDoc,
  pageNumber,
  scale,
  appearance,
  highlightRects,
  isActiveSearchPage,
  onPageTextExtracted,
}: PdfPageViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawImageDataRef = useRef<ImageData | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 612, height: 792 });
  const [textItems, setTextItems] = useState<PositionedTextItem[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [readyVersion, setReadyVersion] = useState(0);

  // Phase 1: Render raw PDF page pixels & extract selectable text layer (only when doc/page/scale changes)
  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderRaw() {
      try {
        setRenderError(null);
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const pixelViewport = page.getViewport({ scale: scale * dpr });

        setSize({ width: viewport.width, height: viewport.height });

        const offscreen = document.createElement('canvas');
        offscreen.width = Math.ceil(pixelViewport.width);
        offscreen.height = Math.ceil(pixelViewport.height);
        const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
        if (!offCtx) return;

        // Paint crisp white paper base before rendering PDF page so transparency inverts predictably
        offCtx.fillStyle = '#FFFFFF';
        offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

        renderTask = page.render({
          canvas: offscreen,
          canvasContext: offCtx,
          viewport: pixelViewport,
        });
        await renderTask.promise;
        if (cancelled) return;

        rawImageDataRef.current = offCtx.getImageData(0, 0, offscreen.width, offscreen.height);

        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = offscreen.width;
          canvas.height = offscreen.height;
        }

        // Extract selectable text items
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const positioned: PositionedTextItem[] = [];
        const plainChunks: string[] = [];

        for (const item of textContent.items) {
          if (!('str' in item) || !item.str) continue;
          plainChunks.push(item.str);
          const tx = item.transform;
          // Transform PDF baseline coordinate into CSS viewport coordinate
          const [vx, vy] = viewport.convertToViewportPoint(tx[4], tx[5]);
          const fontHeight = Math.hypot(tx[2], tx[3]) * scale;
          const fontSize = Math.max(6, fontHeight);
          const horizScale = item.width > 0 ? Math.max(0.5, (item.width * scale) / (item.str.length * fontSize * 0.55 || 1)) : 1;

          positioned.push({
            str: item.str,
            left: vx,
            top: vy - fontSize * 0.85,
            fontSize,
            scaleX: Math.min(2.2, horizScale),
          });
        }

        setTextItems(positioned);
        onPageTextExtracted?.(pageNumber, plainChunks.join(' '));
        setReadyVersion((v) => v + 1);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          if (!msg.toLowerCase().includes('cancel')) {
            setRenderError('Unable to render this page.');
          }
        }
      }
    }

    renderRaw();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel error
      }
    };
  }, [pdfDoc, pageNumber, scale, onPageTextExtracted]);

  // Phase 2: Instant pixel-level color filter application (no PDF re-parse needed!)
  useEffect(() => {
    const raw = rawImageDataRef.current;
    const canvas = canvasRef.current;
    if (!raw || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const filtered = ctx.createImageData(raw.width, raw.height);
    applyPageColorFilter(raw.data, filtered.data, appearance);
    ctx.putImageData(filtered, 0, 0);
  }, [appearance, readyVersion]);

  const backdropHex = getPaperBackdropHex(appearance);

  return (
    <div
      className="relative shrink-0 overflow-hidden shadow-md border border-slate-300/70 dark:border-slate-700/80 select-none"
      style={{
        width: `${size.width}px`,
        height: `${size.height}px`,
        backgroundColor: backdropHex,
      }}
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        aria-label={`PDF page ${pageNumber}`}
      />

      {/* Visual search result highlight overlay */}
      {highlightRects.length > 0 && (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {highlightRects.map((rect, idx) => (
            <div
              key={`${pageNumber}-${idx}`}
              className={`absolute rounded-[2px] ${
                isActiveSearchPage
                  ? 'bg-amber-400/45 ring-1 ring-amber-500/80'
                  : 'bg-amber-300/30'
              }`}
              style={{
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${Math.max(rect.width * 100, 1.2)}%`,
                height: `${Math.max(rect.height * 100, 1.6)}%`,
              }}
            />
          ))}
        </div>
      )}

      {/* Selectable text overlay for native copy */}
      <div className="pdf-text-layer">
        {textItems.map((t, idx) => (
          <span
            key={idx}
            style={{
              left: `${t.left}px`,
              top: `${t.top}px`,
              fontSize: `${t.fontSize}px`,
              transform: `scaleX(${t.scaleX})`,
            }}
          >
            {t.str}
          </span>
        ))}
      </div>

      {renderError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100/95 dark:bg-slate-900/95 text-sm text-rose-600 dark:text-rose-400 p-6 text-center">
          {renderError}
        </div>
      )}
    </div>
  );
}
