import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Eye,
  Info,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  Search,
  SlidersHorizontal,
  Square,
  Sun,
  SunMoon,
  Timer,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AppearanceSettings,
  AppRoute,
  LibraryDocument,
  PageViewLayout,
  PdfColorMode,
  PersistedReaderState,
  SearchMatch,
  SearchRect,
  ToolbarConfig,
} from './types/reader';
import {
  deletePdfBytes,
  loadPdfBytes,
  loadPersistedState,
  savePersistedState,
  storePdfBytes,
} from './lib/storage';
import { getSamplePdfBytes } from './lib/samplePdfs';
import {
  detectBookFormat,
  FILE_INPUT_ACCEPT,
  parseBookBytes,
  revokeParsedBook,
  type ParsedBook,
} from './lib/bookLoader';
import { COLOR_MODE_META } from './lib/colorFilter';
import { playStartupChime, playStudyBell } from './lib/sound';
import { PdfPageView } from './components/PdfPageView';
import { BookPageView } from './components/BookPageView';
import { AppearancePanel } from './components/AppearancePanel';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { WindowsBuildView } from './components/WindowsBuildView';
import { ShortcutButton } from './components/ShortcutButton';
import { AboutModal, StartupAboutPopup } from './components/AboutModal';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

type DirectoryHandleMap = Map<string, FileSystemDirectoryHandle>;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [state, setState] = useState<PersistedReaderState>(() => loadPersistedState());
  const [route, setRoute] = useState<AppRoute>('library');
  const [activeDoc, setActiveDoc] = useState<LibraryDocument | null>(null);
  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const [parsedBook, setParsedBook] = useState<ParsedBook | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.2);
  const [layout, setLayout] = useState<PageViewLayout>('single');
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [showStartupAbout, setShowStartupAbout] = useState(true);

  // Study tools: Reading Ruler & Pomodoro Timer
  const [rulerEnabled, setRulerEnabled] = useState(false);
  const [rulerY, setRulerY] = useState(260);
  const [isTimerOpen, setIsTimerOpen] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(-1);

  const [scrollDir, setScrollDir] = useState<-1 | 0 | 1>(0);
  const lastNonOriginalModeRef = useRef<'dark' | 'fullInversion'>('dark');

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const pageTextCacheRef = useRef<Map<number, string>>(new Map());
  const dirHandlesRef = useRef<DirectoryHandleMap>(new Map());
  const toastTimerRef = useRef<number | null>(null);

  const totalPages = pdfProxy ? pdfProxy.numPages : parsedBook ? parsedBook.pages.length : 0;
  const hasActiveDocument = Boolean(pdfProxy || parsedBook);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // 2-second startup About popup & 2-second harmonic chime sound
  useEffect(() => {
    const started = playStartupChime();
    const unlockOnce = () => {
      playStartupChime();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    if (!started) {
      window.addEventListener('pointerdown', unlockOnce, { once: true });
    }
    const hideTimer = window.setTimeout(() => setShowStartupAbout(false), 2150);
    return () => {
      window.clearTimeout(hideTimer);
      window.removeEventListener('pointerdown', unlockOnce);
    };
  }, []);

  // Pomodoro study timer countdown
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playStudyBell();
          showToast('Study session complete — take a short break.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, showToast]);

  // Persist state on change
  useEffect(() => {
    savePersistedState(state);
  }, [state]);

  // Sync light/dark theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.isDarkTheme) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [state.isDarkTheme]);

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Smooth continuous auto-scroll loop
  useEffect(() => {
    if (scrollDir === 0 || route !== 'reader' || totalPages === 0) return;

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const el = viewportRef.current;
      if (el) {
        const delta = state.autoScrollSpeed * dt * scrollDir;
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        const nextTop = el.scrollTop + delta;

        if (scrollDir > 0 && nextTop >= maxScroll) {
          if (currentPage < totalPages) {
            setCurrentPage((p) => Math.min(totalPages, p + (layout === 'double' ? 2 : 1)));
            el.scrollTop = 0;
          } else {
            setScrollDir(0);
            return;
          }
        } else if (scrollDir < 0 && nextTop <= 0) {
          if (currentPage > 1) {
            setCurrentPage((p) => Math.max(1, p - (layout === 'double' ? 2 : 1)));
            el.scrollTop = maxScroll;
          } else {
            setScrollDir(0);
            return;
          }
        } else {
          el.scrollTop = nextTop;
        }
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [scrollDir, state.autoScrollSpeed, route, totalPages, currentPage, layout]);

  // Save reading position automatically
  useEffect(() => {
    if (!activeDoc || totalPages === 0) return;
    setState((prev) => {
      const docs = prev.documents.map((d) =>
        d.id === activeDoc.id
          ? {
              ...d,
              pageCount: totalPages,
              lastPage: currentPage,
              lastOpenedAt: new Date().toISOString(),
            }
          : d
      );
      const history = prev.history.map((h, i) =>
        i === 0 && h.docId === activeDoc.id
          ? { ...h, lastPage: currentPage, pageCount: totalPages, openedAt: new Date().toISOString() }
          : h
      );
      return { ...prev, documents: docs, history };
    });
  }, [currentPage, activeDoc, totalPages]);

  const setColorMode = useCallback(
    (mode: PdfColorMode) => {
      if (mode === 'dark' || mode === 'fullInversion') {
        lastNonOriginalModeRef.current = mode;
      }
      setState((prev) => ({ ...prev, appearance: { ...prev.appearance, mode } }));
      const label = COLOR_MODE_META.find((m) => m.id === mode)?.label ?? mode;
      showToast(`Color mode: ${label}`);
    },
    [showToast]
  );

  const openPdfFromBytes = useCallback(
    async (doc: LibraryDocument, bytes: ArrayBuffer, startPage?: number) => {
      setLoadingDoc(true);
      setErrorBanner(null);
      setScrollDir(0);
      setSearchMatches([]);
      setActiveMatchIdx(-1);
      pageTextCacheRef.current.clear();

      const format = doc.format || detectBookFormat(doc.fileName) || 'pdf';

      try {
        let pageCount = 0;
        let nextPdf: PDFDocumentProxy | null = null;
        let nextBook: ParsedBook | null = null;

        if (format === 'pdf') {
          const loadingTask = pdfjsLib.getDocument({ data: bytes.slice(0) });
          nextPdf = await loadingTask.promise;
          pageCount = nextPdf.numPages;
        } else {
          nextBook = await parseBookBytes(format, bytes, doc.name);
          pageCount = nextBook.pages.length;
          nextBook.pages.forEach((p) => {
            if (p.plainText) pageTextCacheRef.current.set(p.pageNumber, p.plainText);
          });
        }

        const targetPage = Math.max(1, Math.min(pageCount, startPage ?? doc.lastPage ?? 1));

        setPdfProxy((prev) => {
          prev?.cleanup();
          return nextPdf;
        });
        setParsedBook((prev) => {
          revokeParsedBook(prev);
          return nextBook;
        });

        const updatedDoc: LibraryDocument = {
          ...doc,
          format,
          pageCount,
          sizeBytes: doc.sizeBytes || bytes.byteLength,
          lastPage: targetPage,
          lastOpenedAt: new Date().toISOString(),
        };
        setActiveDoc(updatedDoc);
        setCurrentPage(targetPage);
        setRoute('reader');

        setState((prev) => {
          const exists = prev.documents.some((d) => d.id === updatedDoc.id);
          const documents = exists
            ? prev.documents.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
            : [updatedDoc, ...prev.documents];
          const history = [
            {
              id: `${updatedDoc.id}-${Date.now()}`,
              docId: updatedDoc.id,
              docName: updatedDoc.name,
              lastPage: targetPage,
              pageCount,
              openedAt: new Date().toISOString(),
            },
            ...prev.history.filter((h) => h.docId !== updatedDoc.id),
          ].slice(0, 60);
          return { ...prev, documents, history, totalPagesReadToday: prev.totalPagesReadToday + 1 };
        });

        if (viewportRef.current) viewportRef.current.scrollTop = 0;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'This file appears corrupted, encrypted, or unsupported.';
        setErrorBanner(`Unable to open ${format.toUpperCase()} file: ${msg}`);
      } finally {
        setLoadingDoc(false);
      }
    },
    []
  );

  const handleOpenDocument = useCallback(
    async (doc: LibraryDocument, page?: number) => {
      setErrorBanner(null);
      let bytes: ArrayBuffer | null = null;
      if (doc.isSample && doc.sampleKey) {
        bytes = await getSamplePdfBytes(doc.sampleKey);
      } else {
        bytes = await loadPdfBytes(doc.id);
      }
      if (!bytes) {
        setErrorBanner(
          `"${doc.name}" is no longer cached in browser storage. Please re-open it using Open.`
        );
        return;
      }
      await openPdfFromBytes(doc, bytes, page);
    },
    [openPdfFromBytes]
  );

  const importFiles = useCallback(
    async (fileList: File[], folderName = 'Imported Books', folderId = 'folder-imported', autoOpenFirst = false) => {
      const supported = fileList.filter((f) => detectBookFormat(f.name) !== null);
      if (supported.length === 0) {
        showToast('No supported files (.pdf, .epub, .cbz, .fb2, .txt, .md) found.');
        return;
      }

      const now = new Date().toISOString();
      const newDocs: LibraryDocument[] = [];
      let firstBytes: ArrayBuffer | null = null;

      for (const file of supported) {
        const format = detectBookFormat(file.name)!;
        const bytes = await file.arrayBuffer();
        const id = `${format}-${file.name}-${file.size}-${file.lastModified}`;
        await storePdfBytes(id, bytes);

        let pageCount = 0;
        if (format === 'pdf') {
          try {
            const probeTask = pdfjsLib.getDocument({ data: bytes.slice(0) });
            const probe = await probeTask.promise;
            pageCount = probe.numPages;
            await probeTask.destroy();
          } catch {
            // graceful error on open
          }
        } else {
          try {
            const parsed = await parseBookBytes(format, bytes, file.name.replace(/\.[^.]+$/, ''));
            pageCount = parsed.pages.length;
            revokeParsedBook(parsed);
          } catch {
            // graceful error on open
          }
        }

        newDocs.push({
          id,
          name: file.name.replace(/\.(pdf|epub|cbz|fb2|txt|md|markdown)$/i, ''),
          fileName: file.name,
          format,
          folderId,
          folderName,
          sizeBytes: file.size,
          pageCount,
          lastPage: 1,
          lastOpenedAt: null,
          addedAt: now,
          isFavorite: false,
        });
        if (!firstBytes) firstBytes = bytes;
      }

      setState((prev) => {
        const existingIds = new Set(prev.documents.map((d) => d.id));
        const mergedDocs = [...newDocs.filter((d) => !existingIds.has(d.id)), ...prev.documents];
        const hasFolder = prev.folders.some((f) => f.id === folderId);
        const folders = hasFolder
          ? prev.folders.map((f) =>
              f.id === folderId
                ? {
                    ...f,
                    pdfCount: mergedDocs.filter((d) => d.folderId === folderId).length,
                    lastScannedAt: now,
                  }
                : f
            )
          : [
              ...prev.folders,
              {
                id: folderId,
                name: folderName,
                pdfCount: newDocs.length,
                lastScannedAt: now,
                hasNativeHandle: dirHandlesRef.current.has(folderId),
              },
            ];
        return { ...prev, documents: mergedDocs, folders };
      });

      if (autoOpenFirst && newDocs[0] && firstBytes) {
        await openPdfFromBytes(newDocs[0], firstBytes, 1);
      } else {
        showToast(`Indexed ${newDocs.length} file(s) in ${folderName}.`);
      }
    },
    [openPdfFromBytes, showToast]
  );

  const handleAddFolder = useCallback(async () => {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker;
    if (typeof picker === 'function') {
      try {
        const handle = await picker();
        const folderId = `folder-${handle.name}-${Date.now()}`;
        dirHandlesRef.current.set(folderId, handle);
        const collected: File[] = [];
        for await (const [, entry] of (handle as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries()) {
          if (entry.kind === 'file' && detectBookFormat(entry.name) !== null) {
            collected.push(await (entry as FileSystemFileHandle).getFile());
          }
        }
        await importFiles(collected, handle.name, folderId, false);
        return;
      } catch {
        // Fallback smoothly inside iframe
      }
    }
    folderInputRef.current?.click();
  }, [importFiles]);

  const handleRefreshFolders = useCallback(async () => {
    let refreshedCount = 0;
    for (const [folderId, handle] of dirHandlesRef.current.entries()) {
      try {
        const collected: File[] = [];
        for await (const [, entry] of (handle as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries()) {
          if (entry.kind === 'file' && detectBookFormat(entry.name) !== null) {
            collected.push(await (entry as FileSystemFileHandle).getFile());
          }
        }
        await importFiles(collected, handle.name, folderId, false);
        refreshedCount++;
      } catch {
        // ignore revoked handle
      }
    }
    setState((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => ({
        ...f,
        pdfCount: prev.documents.filter((d) => d.folderId === f.id).length,
        lastScannedAt: new Date().toISOString(),
      })),
    }));
    showToast(refreshedCount > 0 ? `Refreshed ${refreshedCount} folder(s).` : 'Library refreshed.');
  }, [importFiles, showToast]);

  const handleToggleOriginalDark = useCallback(() => {
    setState((prev) => {
      if (prev.appearance.mode !== 'original') {
        if (prev.appearance.mode === 'dark' || prev.appearance.mode === 'fullInversion') {
          lastNonOriginalModeRef.current = prev.appearance.mode;
        }
        return { ...prev, appearance: { ...prev.appearance, mode: 'original' } };
      }
      return { ...prev, appearance: { ...prev.appearance, mode: lastNonOriginalModeRef.current } };
    });
  }, []);

  const handleToggleBookmark = useCallback(() => {
    if (!activeDoc) return;
    setState((prev) => {
      const existing = prev.bookmarks.find(
        (b) => b.docId === activeDoc.id && b.pageNumber === currentPage
      );
      if (existing) {
        showToast(`Bookmark removed (p.${currentPage})`);
        return { ...prev, bookmarks: prev.bookmarks.filter((b) => b.id !== existing.id) };
      }
      showToast(`Bookmarked page ${currentPage}`);
      return {
        ...prev,
        bookmarks: [
          {
            id: `bm-${activeDoc.id}-${currentPage}-${Date.now()}`,
            docId: activeDoc.id,
            docName: activeDoc.name,
            pageNumber: currentPage,
            label: `${activeDoc.name} · Page ${currentPage}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.bookmarks,
        ],
      };
    });
  }, [activeDoc, currentPage, showToast]);

  const handleSearch = useCallback(async () => {
    if (!hasActiveDocument || !searchQuery.trim()) {
      setSearchMatches([]);
      setActiveMatchIdx(-1);
      return;
    }
    const needle = searchQuery.trim().toLowerCase();
    const tokens = needle.split(/\s+/).filter(Boolean);
    setSearching(true);
    const matches: SearchMatch[] = [];

    try {
      if (pdfProxy) {
        for (let p = 1; p <= pdfProxy.numPages; p++) {
          const page = await pdfProxy.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const items = content.items.filter(
            (i): i is typeof i & { str: string; transform: number[]; width: number; height: number } =>
              'str' in i && Boolean(i.str)
          );
          const joined = items.map((i) => i.str).join(' ');
          const lower = joined.toLowerCase();
          const idx = lower.indexOf(needle);
          if (idx === -1) continue;

          const rects: SearchRect[] = [];
          for (const item of items) {
            const itemLower = item.str.toLowerCase();
            if (tokens.some((t) => itemLower.includes(t)) && itemLower.trim().length > 0) {
              const [vx, vy] = vp.convertToViewportPoint(item.transform[4], item.transform[5]);
              const fh = Math.max(8, Math.hypot(item.transform[2], item.transform[3]));
              rects.push({
                x: Math.max(0, vx / vp.width),
                y: Math.max(0, (vy - fh * 0.9) / vp.height),
                width: Math.min(1, Math.max(0.02, item.width / vp.width)),
                height: Math.min(1, (fh * 1.15) / vp.height),
              });
            }
          }

          const start = Math.max(0, idx - 38);
          const end = Math.min(joined.length, idx + needle.length + 52);
          matches.push({
            pageNumber: p,
            snippet: `${start > 0 ? '…' : ''}${joined.slice(start, end).trim()}${end < joined.length ? '…' : ''}`,
            rects,
          });
        }
      } else if (parsedBook) {
        for (const page of parsedBook.pages) {
          const lower = page.plainText.toLowerCase();
          const idx = lower.indexOf(needle);
          if (idx === -1) continue;
          const start = Math.max(0, idx - 38);
          const end = Math.min(page.plainText.length, idx + needle.length + 52);
          matches.push({
            pageNumber: page.pageNumber,
            snippet: `${start > 0 ? '…' : ''}${page.plainText.slice(start, end).trim()}${end < page.plainText.length ? '…' : ''}`,
            rects: [],
          });
        }
      }

      setSearchMatches(matches);
      if (matches.length > 0) {
        setActiveMatchIdx(0);
        setCurrentPage(matches[0].pageNumber);
        showToast(`${matches.length} page match(es)`);
      } else {
        setActiveMatchIdx(-1);
        showToast('No matching text found');
      }
    } finally {
      setSearching(false);
    }
  }, [hasActiveDocument, pdfProxy, parsedBook, searchQuery, showToast]);

  const moveSearchHit = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const next = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setActiveMatchIdx(next);
      setCurrentPage(searchMatches[next].pageNumber);
    },
    [searchMatches, activeMatchIdx]
  );

  const handleFitWidth = useCallback(async () => {
    if (!viewportRef.current) return;
    if (pdfProxy) {
      const page = await pdfProxy.getPage(currentPage);
      const vp = page.getViewport({ scale: 1 });
      const availW = viewportRef.current.clientWidth - 48;
      const divisor = layout === 'double' ? vp.width * 2 + 16 : vp.width;
      setScale(Math.max(0.5, Math.min(2.6, Number((availW / divisor).toFixed(2)))));
    } else {
      setScale(layout === 'double' ? 0.9 : 1.25);
    }
  }, [pdfProxy, currentPage, layout]);

  const handleFitPage = useCallback(async () => {
    if (!viewportRef.current) return;
    if (pdfProxy) {
      const page = await pdfProxy.getPage(currentPage);
      const vp = page.getViewport({ scale: 1 });
      const availH = viewportRef.current.clientHeight - 88;
      const availW = viewportRef.current.clientWidth - 48;
      const ratio = Math.min(availH / vp.height, availW / (layout === 'double' ? vp.width * 2 + 16 : vp.width));
      setScale(Math.max(0.5, Math.min(2.4, Number(ratio.toFixed(2)))));
    } else {
      setScale(1.0);
    }
  }, [pdfProxy, currentPage, layout]);

  const handleCopyPageText = useCallback(async () => {
    const cached = pageTextCacheRef.current.get(currentPage);
    if (!cached || !cached.trim()) {
      showToast('No selectable text on this page');
      return;
    }
    try {
      await navigator.clipboard.writeText(cached);
      showToast(`Copied page ${currentPage} text`);
    } catch {
      showToast('Clipboard blocked');
    }
  }, [currentPage, showToast]);

  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (next) document.documentElement.requestFullscreen?.().catch(() => undefined);
      else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
      return next;
    });
  }, []);

  // Simple, ultra-fast global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && key === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'f' && route === 'reader') {
        e.preventDefault();
        setIsSearchOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'd') {
        e.preventDefault();
        handleToggleOriginalDark();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'b' && route === 'reader' && activeDoc) {
        e.preventDefault();
        handleToggleBookmark();
        return;
      }
      if (e.key === 'F11' && route === 'reader') {
        e.preventDefault();
        handleToggleFullscreen();
        return;
      }
      if (e.key === 'Escape') {
        if (isAboutOpen) setIsAboutOpen(false);
        else if (isTimerOpen) setIsTimerOpen(false);
        else if (isFullscreen) setIsFullscreen(false);
        return;
      }

      if (inInput) return;

      // Single-key shortcuts (super fast!)
      if (key === 'a') {
        setIsAboutOpen((v) => !v);
        return;
      }
      if (route !== 'reader' || totalPages === 0) return;

      const step = layout === 'double' ? 2 : 1;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPage((p) => Math.min(totalPages, p + step));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPage((p) => Math.max(1, p - step));
      } else if (key === '+' || key === '=') {
        e.preventDefault();
        setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))));
      } else if (key === '-') {
        e.preventDefault();
        setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
      } else if (key === 'w') {
        handleFitWidth();
      } else if (key === 'f') {
        handleFitPage();
      } else if (key === 'd') {
        handleToggleOriginalDark();
      } else if (key === 'i') {
        setColorMode(state.appearance.mode === 'fullInversion' ? 'original' : 'fullInversion');
      } else if (key === 'e') {
        setColorMode(state.appearance.mode === 'eyeComfort' ? 'original' : 'eyeComfort');
      } else if (key === '1') {
        setColorMode('original');
      } else if (key === '4') {
        setColorMode('sepia');
      } else if (key === '5') {
        setColorMode('grayscale');
      } else if (key === '7') {
        setColorMode('custom');
      } else if (key === 'b') {
        handleToggleBookmark();
      } else if (key === '2') {
        setLayout((l) => (l === 'single' ? 'double' : 'single'));
      } else if (key === 's') {
        setScrollDir((d) => (d === 0 ? 1 : 0));
      } else if (key === 'r') {
        setRulerEnabled((v) => !v);
      } else if (key === 't') {
        setIsTimerOpen((v) => !v);
      } else if (key === 'c') {
        setIsAppearanceOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    route,
    activeDoc,
    totalPages,
    layout,
    isFullscreen,
    isAboutOpen,
    isTimerOpen,
    state.appearance.mode,
    handleToggleOriginalDark,
    handleToggleBookmark,
    handleToggleFullscreen,
    handleFitWidth,
    handleFitPage,
    setColorMode,
  ]);

  const isPageBookmarked = activeDoc
    ? state.bookmarks.some((b) => b.docId === activeDoc.id && b.pageNumber === currentPage)
    : false;

  const progressPct = totalPages > 0 ? Math.round((currentPage / totalPages) * 100) : 0;
  const getMatchRectsForPage = (pageNum: number) =>
    searchMatches.find((m) => m.pageNumber === pageNum)?.rects ?? [];

  const handleOpenReaderTab = () => {
    if (activeDoc && hasActiveDocument) setRoute('reader');
    else if (state.documents[0]) handleOpenDocument(state.documents[0]);
  };

  return (
    <div className="h-screen w-full flex flex-col bg-gradient-to-br from-[#EDF3FB] via-[#F4F7FC] to-[#E9F0FA] dark:from-[#070B12] dark:via-[#0B101A] dark:to-[#080E18] text-slate-900 dark:text-slate-100 overflow-hidden relative">
      {/* Hidden File & Folder Pickers */}
      <input
        ref={fileInputRef}
        type="file"
        accept={FILE_INPUT_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) importFiles(files, 'Opened Books', 'folder-opened', true);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        accept={FILE_INPUT_ACCEPT}
        multiple
        className="hidden"
        {...({ webkitdirectory: '' } as Record<string, string>)}
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            const firstPath = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
            const dirName = firstPath.split('/')[0] || 'Local Folder';
            importFiles(files, dirName, `folder-${dirName}`, false);
          }
          e.target.value = '';
        }}
      />

      {/* 2-Second Startup Mini About Popup */}
      {showStartupAbout && (
        <StartupAboutPopup
          onOpenAbout={() => {
            setShowStartupAbout(false);
            setIsAboutOpen(true);
          }}
        />
      )}

      {/* Full About Modal */}
      {isAboutOpen && <AboutModal onClose={() => setIsAboutOpen(false)} />}

      {/* Ultra-Slim Frosted Glass Top Bar */}
      {!isFullscreen && (
        <header className="shrink-0 h-11 px-4 glass-panel border-x-0 border-t-0 flex items-center justify-between gap-4 z-30">
          <button
            type="button"
            onClick={() => setRoute('library')}
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/app-logo.png"
              alt="FolioReader"
              className="w-6 h-6 rounded-md object-cover border border-sky-400/50"
            />
            FolioReader
          </button>

          <nav className="flex items-center gap-4 text-xs font-medium">
            {(
              [
                ['library', 'Library', () => setRoute('library')],
                ['reader', 'Reader', handleOpenReaderTab],
                ['history', 'History', () => setRoute('history')],
                ['windows', 'Windows EXE', () => setRoute('windows')],
              ] as const
            ).map(([id, label, onClick]) => (
              <button
                key={id}
                type="button"
                onClick={onClick}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === id
                    ? 'border-sky-500 text-sky-700 dark:text-sky-300'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <ShortcutButton
              label="About Developer"
              shortcut="A"
              tooltipPosition="bottom"
              onClick={() => setIsAboutOpen(true)}
              className="p-1.5"
            >
              <Info className="w-3.5 h-3.5" />
            </ShortcutButton>

            <ShortcutButton
              label={state.isDarkTheme ? 'Light Theme' : 'Dark Theme'}
              tooltipPosition="bottom"
              onClick={() => setState((prev) => ({ ...prev, isDarkTheme: !prev.isDarkTheme }))}
              className="p-1.5"
            >
              {state.isDarkTheme ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </ShortcutButton>

            <ShortcutButton
              primary
              label="Open PDF or Book"
              shortcut="Ctrl+O"
              tooltipPosition="bottom"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 text-[11.5px] font-medium gap-1"
            >
              <Upload className="w-3 h-3" />
              Open
            </ShortcutButton>
          </div>
        </header>
      )}

      {/* Graceful Error Banner */}
      {errorBanner && (
        <div className="shrink-0 px-4 py-1.5 bg-rose-500/15 border-b border-rose-400/40 flex items-center justify-between text-xs text-rose-700 dark:text-rose-200">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="p-0.5 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Views */}
      {route === 'library' && (
        <DashboardView
          documents={state.documents}
          folders={state.folders}
          bookmarks={state.bookmarks}
          totalPagesReadToday={state.totalPagesReadToday}
          onOpenDocument={handleOpenDocument}
          onToggleFavorite={(docId) =>
            setState((prev) => ({
              ...prev,
              documents: prev.documents.map((d) =>
                d.id === docId ? { ...d, isFavorite: !d.isFavorite } : d
              ),
            }))
          }
          onRemoveDocument={(docId) => {
            deletePdfBytes(docId).catch(() => undefined);
            setState((prev) => ({
              ...prev,
              documents: prev.documents.filter((d) => d.id !== docId),
              bookmarks: prev.bookmarks.filter((b) => b.docId !== docId),
            }));
          }}
          onOpenFilePicker={() => fileInputRef.current?.click()}
          onAddFolder={handleAddFolder}
          onRefreshFolders={handleRefreshFolders}
          onDeleteBookmark={(id) =>
            setState((prev) => ({
              ...prev,
              bookmarks: prev.bookmarks.filter((b) => b.id !== id),
            }))
          }
        />
      )}

      {route === 'history' && (
        <HistoryView
          history={state.history}
          bookmarks={state.bookmarks}
          documents={state.documents}
          onOpenDocument={handleOpenDocument}
          onClearHistory={() => setState((prev) => ({ ...prev, history: [] }))}
          onDeleteBookmark={(id) =>
            setState((prev) => ({
              ...prev,
              bookmarks: prev.bookmarks.filter((b) => b.id !== id),
            }))
          }
        />
      )}

      {route === 'windows' && <WindowsBuildView />}

      {route === 'reader' && (
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          {/* Compact Top-Right Search Overlay */}
          {isSearchOpen && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 glass-dock rounded-xl px-3 py-1.5 flex items-center gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearch();
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find text in book..."
                  className="w-52 px-2.5 py-1 text-xs rounded-lg border border-sky-400/40 bg-white/80 dark:bg-slate-900/80 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="neon-btn-primary px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                >
                  {searching ? '…' : 'Find'}
                </button>
              </form>

              {searchMatches.length > 0 && (
                <div className="flex items-center gap-1 text-[11px]">
                  <span className="font-mono tabular-nums px-1">
                    {activeMatchIdx + 1}/{searchMatches.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => moveSearchHit(-1)}
                    className="neon-btn px-1.5 py-0.5 rounded text-[11px] cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSearchHit(1)}
                    className="neon-btn px-1.5 py-0.5 rounded text-[11px] cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setSearchMatches([]);
                  setActiveMatchIdx(-1);
                }}
                className="neon-btn p-1 rounded-md cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Compact Pomodoro Study Timer Popover */}
          {isTimerOpen && (
            <div className="absolute bottom-16 right-4 z-40 glass-dock rounded-2xl p-3.5 w-56 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Timer className="w-3.5 h-3.5 text-sky-500" />
                  Study Timer
                </span>
                <button type="button" onClick={() => setIsTimerOpen(false)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-center font-mono text-2xl font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                {formatTimer(timerSeconds)}
              </div>
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((v) => !v)}
                  className="neon-btn-primary px-3 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {timerRunning ? 'Pause' : 'Start'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSeconds(25 * 60);
                  }}
                  className="neon-btn p-1.5 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1 pt-1 border-t border-sky-400/20">
                {[5, 15, 25].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerSeconds(m * 60);
                    }}
                    className="neon-btn py-0.5 rounded text-[10.5px] font-mono cursor-pointer"
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Subtle Transient Toast inside Reader */}
          {toast && (
            <div className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-40 glass-dock px-3 py-1 rounded-full text-[11px] font-medium">
              {toast}
            </div>
          )}

          {/* Maximized PDF / Book Reading Canvas */}
          <div
            ref={viewportRef}
            onMouseMove={(e) => {
              if (!rulerEnabled) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setRulerY(e.clientY - rect.top);
            }}
            className="flex-1 overflow-auto p-3 lg:p-5 pb-20 relative"
          >
            {/* Optional Reading Ruler Focus Guide */}
            {rulerEnabled && hasActiveDocument && (
              <div
                className="pointer-events-none fixed left-0 right-0 z-20 h-9 border-y border-sky-400/50 bg-sky-400/10"
                style={{ top: `${Math.max(48, Math.min(window.innerHeight - 80, rulerY + (isFullscreen ? 0 : 44) - 18))}px` }}
              />
            )}

            {loadingDoc ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Loading book…
              </div>
            ) : !hasActiveDocument ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-center max-w-sm mx-auto">
                <BookOpen className="w-9 h-9 text-sky-500" />
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Open a PDF, EPUB, CBZ, FB2, TXT, or Markdown book to start reading.
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('library')}
                  className="neon-btn-primary px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                >
                  Open Library
                </button>
              </div>
            ) : pdfProxy ? (
              <div className="flex items-start justify-center gap-4 min-w-fit">
                <PdfPageView
                  pdfDoc={pdfProxy}
                  pageNumber={currentPage}
                  scale={scale}
                  appearance={state.appearance}
                  highlightRects={getMatchRectsForPage(currentPage)}
                  isActiveSearchPage={searchMatches[activeMatchIdx]?.pageNumber === currentPage}
                  onPageTextExtracted={(pg, txt) => pageTextCacheRef.current.set(pg, txt)}
                />
                {layout === 'double' && currentPage + 1 <= pdfProxy.numPages && (
                  <PdfPageView
                    pdfDoc={pdfProxy}
                    pageNumber={currentPage + 1}
                    scale={scale}
                    appearance={state.appearance}
                    highlightRects={getMatchRectsForPage(currentPage + 1)}
                    isActiveSearchPage={searchMatches[activeMatchIdx]?.pageNumber === currentPage + 1}
                    onPageTextExtracted={(pg, txt) => pageTextCacheRef.current.set(pg, txt)}
                  />
                )}
              </div>
            ) : parsedBook && parsedBook.pages[currentPage - 1] ? (
              <div className="flex items-start justify-center gap-4 min-w-fit">
                <BookPageView
                  page={parsedBook.pages[currentPage - 1]}
                  scale={scale}
                  appearance={state.appearance}
                  searchQuery={searchQuery}
                />
                {layout === 'double' && parsedBook.pages[currentPage] && (
                  <BookPageView
                    page={parsedBook.pages[currentPage]}
                    scale={scale}
                    appearance={state.appearance}
                    searchQuery={searchQuery}
                  />
                )}
              </div>
            ) : null}
          </div>

          {/* Slim Collapsible Appearance Drawer */}
          {isAppearanceOpen && (
            <AppearancePanel
              appearance={state.appearance}
              onChange={(next: AppearanceSettings) => {
                if (next.mode === 'dark' || next.mode === 'fullInversion') {
                  lastNonOriginalModeRef.current = next.mode;
                }
                setState((prev) => ({ ...prev, appearance: next }));
              }}
              onToggleOriginalDark={handleToggleOriginalDark}
              toolbar={state.toolbar}
              onToolbarChange={(next: ToolbarConfig) =>
                setState((prev) => ({ ...prev, toolbar: next }))
              }
              onClose={() => setIsAppearanceOpen(false)}
            />
          )}

          {/* Floating Apple Dock–Style Ultra-Slim Neon Toolbar */}
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-[96vw]">
            <div className="glass-dock rounded-2xl px-2.5 py-1.5 flex items-center gap-1 overflow-x-auto">
              {/* Page Navigation */}
              <ShortcutButton
                label="Prev Page"
                shortcut="←"
                disabled={!hasActiveDocument || currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - (layout === 'double' ? 2 : 1)))}
                className="p-1.5"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </ShortcutButton>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = parseInt(pageInput, 10);
                  if (totalPages > 0 && !Number.isNaN(num)) {
                    setCurrentPage(Math.max(1, Math.min(totalPages, num)));
                  }
                }}
                className="flex items-center gap-1 px-1 text-[11px] font-mono tabular-nums shrink-0"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  className="w-9 text-center py-0.5 rounded-md border border-sky-400/40 bg-white/75 dark:bg-slate-900/75"
                  aria-label="Page number"
                />
                <span className="opacity-65">/{totalPages || '—'}</span>
              </form>

              <ShortcutButton
                label="Next Page"
                shortcut="→"
                disabled={!hasActiveDocument || currentPage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) =>
                    totalPages > 0 ? Math.min(totalPages, p + (layout === 'double' ? 2 : 1)) : p
                  )
                }
                className="p-1.5"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </ShortcutButton>

              <div className="w-px h-5 bg-sky-400/30 mx-0.5 shrink-0" />

              {/* Zoom */}
              {state.toolbar.showZoom && (
                <>
                  <ShortcutButton
                    label="Zoom Out"
                    shortcut="-"
                    onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                    className="p-1.5"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </ShortcutButton>
                  <ShortcutButton
                    label="Fit Width"
                    shortcut="W"
                    onClick={handleFitWidth}
                    className="px-1.5 py-1 text-[10.5px] font-mono tabular-nums"
                  >
                    {Math.round(scale * 100)}%
                  </ShortcutButton>
                  <ShortcutButton
                    label="Zoom In"
                    shortcut="+"
                    onClick={() => setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))))}
                    className="p-1.5"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </ShortcutButton>
                </>
              )}

              {/* Quick Color Mode Switches */}
              <div className="w-px h-5 bg-sky-400/30 mx-0.5 shrink-0" />
              <ShortcutButton
                label="Original / Dark"
                shortcut="D"
                active={state.appearance.mode === 'dark'}
                onClick={handleToggleOriginalDark}
                className="p-1.5"
              >
                <SunMoon className="w-3.5 h-3.5" />
              </ShortcutButton>
              <ShortcutButton
                label="Full Invert"
                shortcut="I"
                active={state.appearance.mode === 'fullInversion'}
                onClick={() =>
                  setColorMode(state.appearance.mode === 'fullInversion' ? 'original' : 'fullInversion')
                }
                className="px-2 py-1 text-[10.5px] font-semibold"
              >
                INV
              </ShortcutButton>
              <ShortcutButton
                label="Eye Comfort"
                shortcut="E"
                active={state.appearance.mode === 'eyeComfort'}
                onClick={() =>
                  setColorMode(state.appearance.mode === 'eyeComfort' ? 'original' : 'eyeComfort')
                }
                className="p-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
              </ShortcutButton>

              {/* Auto-Scroll */}
              {state.toolbar.showAutoScroll && (
                <>
                  <div className="w-px h-5 bg-sky-400/30 mx-0.5 shrink-0" />
                  <ShortcutButton
                    label="Scroll Forward"
                    shortcut="S"
                    active={scrollDir === 1}
                    onClick={() => setScrollDir(1)}
                    className="p-1.5"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </ShortcutButton>
                  <ShortcutButton
                    label="Scroll Reverse"
                    active={scrollDir === -1}
                    onClick={() => setScrollDir(-1)}
                    className="p-1.5"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </ShortcutButton>
                  {scrollDir !== 0 && (
                    <ShortcutButton
                      label="Stop Scroll"
                      shortcut="S"
                      onClick={() => setScrollDir(0)}
                      className="p-1.5"
                    >
                      <Square className="w-3 h-3" />
                    </ShortcutButton>
                  )}
                </>
              )}

              <div className="w-px h-5 bg-sky-400/30 mx-0.5 shrink-0" />

              {/* Study Tools */}
              {state.toolbar.showLayout && (
                <ShortcutButton
                  label="Two-Page View"
                  shortcut="2"
                  active={layout === 'double'}
                  onClick={() => setLayout((l) => (l === 'single' ? 'double' : 'single'))}
                  className="p-1.5"
                >
                  <Columns2 className="w-3.5 h-3.5" />
                </ShortcutButton>
              )}

              <ShortcutButton
                label="Reading Ruler"
                shortcut="R"
                active={rulerEnabled}
                onClick={() => setRulerEnabled((v) => !v)}
                className="p-1.5"
              >
                <ScanLine className="w-3.5 h-3.5" />
              </ShortcutButton>

              <ShortcutButton
                label="Study Timer"
                shortcut="T"
                active={isTimerOpen || timerRunning}
                onClick={() => setIsTimerOpen((v) => !v)}
                className={timerRunning ? 'px-2 py-1 text-[10.5px] font-mono gap-1' : 'p-1.5'}
              >
                <Timer className="w-3.5 h-3.5" />
                {timerRunning && <span>{formatTimer(timerSeconds)}</span>}
              </ShortcutButton>

              {state.toolbar.showBookmark && (
                <ShortcutButton
                  label="Bookmark"
                  shortcut="B"
                  active={isPageBookmarked}
                  onClick={handleToggleBookmark}
                  className="p-1.5"
                >
                  <Bookmark className={`w-3.5 h-3.5 ${isPageBookmarked ? 'fill-current' : ''}`} />
                </ShortcutButton>
              )}

              <ShortcutButton
                label="Copy Page Text"
                onClick={handleCopyPageText}
                className="p-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
              </ShortcutButton>

              {state.toolbar.showSearch && (
                <ShortcutButton
                  label="Search"
                  shortcut="Ctrl+F"
                  active={isSearchOpen}
                  onClick={() => setIsSearchOpen((v) => !v)}
                  className="p-1.5"
                >
                  <Search className="w-3.5 h-3.5" />
                </ShortcutButton>
              )}

              <ShortcutButton
                label="Color Panel"
                shortcut="C"
                active={isAppearanceOpen}
                onClick={() => setIsAppearanceOpen((v) => !v)}
                className="p-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </ShortcutButton>

              {state.toolbar.showFullscreen && (
                <ShortcutButton
                  label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  shortcut="F11"
                  active={isFullscreen}
                  onClick={handleToggleFullscreen}
                  className="p-1.5"
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </ShortcutButton>
              )}

              {isFullscreen && (
                <ShortcutButton
                  label="About"
                  shortcut="A"
                  onClick={() => setIsAboutOpen(true)}
                  className="p-1.5"
                >
                  <Info className="w-3.5 h-3.5" />
                </ShortcutButton>
              )}
            </div>
          </div>

          {/* Razor-thin reading progress hairline along bottom edge */}
          <div className="pointer-events-none fixed bottom-0 left-0 right-0 h-[2px] z-30 bg-slate-300/20 dark:bg-slate-800/40">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-blue-600 transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
