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
  Maximize2,
  Minimize2,
  Moon,
  Search,
  SlidersHorizontal,
  Square,
  Sun,
  SunMoon,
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
import { PdfPageView } from './components/PdfPageView';
import { BookPageView } from './components/BookPageView';
import { AppearancePanel } from './components/AppearancePanel';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { WindowsBuildView } from './components/WindowsBuildView';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

type DirectoryHandleMap = Map<string, FileSystemDirectoryHandle>;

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
  const [scale, setScale] = useState(1.15);
  const [layout, setLayout] = useState<PageViewLayout>('single');
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(true);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(-1);

  // Auto-scroll state: 0 = stopped, 1 = forward, -1 = reverse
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
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist state on change
  useEffect(() => {
    savePersistedState(state);
  }, [state]);

  // Apply light/dark theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.isDarkTheme) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.isDarkTheme]);

  // Keep page input box synced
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

  // Save reading position whenever active page changes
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
          `"${doc.name}" is no longer cached in browser storage. Please re-open it using Quick Open PDF.`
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
            // Will report gracefully when opened
          }
        } else {
          try {
            const parsed = await parseBookBytes(format, bytes, file.name.replace(/\.[^.]+$/, ''));
            pageCount = parsed.pages.length;
            revokeParsedBook(parsed);
          } catch {
            // Will report gracefully when opened
          }
        }

        const doc: LibraryDocument = {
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
        };
        newDocs.push(doc);
        if (!firstBytes) firstBytes = bytes;
      }

      setState((prev) => {
        const existingIds = new Set(prev.documents.map((d) => d.id));
        const mergedDocs = [
          ...newDocs.filter((d) => !existingIds.has(d.id)),
          ...prev.documents,
        ];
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
        showToast(`Indexed ${newDocs.length} ${newDocs.length === 1 ? 'file' : 'files'} in ${folderName}.`);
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
            const file = await (entry as FileSystemFileHandle).getFile();
            collected.push(file);
          }
        }
        await importFiles(collected, handle.name, folderId, false);
        return;
      } catch {
        // Fallback smoothly when running inside cross-origin preview iframe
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
            const file = await (entry as FileSystemFileHandle).getFile();
            collected.push(file);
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
    showToast(
      refreshedCount > 0
        ? `Refreshed ${refreshedCount} linked folder(s).`
        : 'Library folders refreshed.'
    );
  }, [importFiles, showToast]);

  const handleToggleOriginalDark = useCallback(() => {
    setState((prev) => {
      if (prev.appearance.mode !== 'original') {
        if (prev.appearance.mode === 'dark' || prev.appearance.mode === 'fullInversion') {
          lastNonOriginalModeRef.current = prev.appearance.mode;
        }
        return { ...prev, appearance: { ...prev.appearance, mode: 'original' } };
      }
      return {
        ...prev,
        appearance: { ...prev.appearance, mode: lastNonOriginalModeRef.current },
      };
    });
  }, []);

  const handleToggleBookmark = useCallback(() => {
    if (!activeDoc) return;
    setState((prev) => {
      const existing = prev.bookmarks.find(
        (b) => b.docId === activeDoc.id && b.pageNumber === currentPage
      );
      if (existing) {
        showToast(`Removed bookmark on page ${currentPage}.`);
        return { ...prev, bookmarks: prev.bookmarks.filter((b) => b.id !== existing.id) };
      }
      showToast(`Bookmarked page ${currentPage}.`);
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
          const snippet = `${start > 0 ? '…' : ''}${joined.slice(start, end).trim()}${end < joined.length ? '…' : ''}`;
          matches.push({ pageNumber: p, snippet, rects });
        }
      } else if (parsedBook) {
        for (const page of parsedBook.pages) {
          const lower = page.plainText.toLowerCase();
          const idx = lower.indexOf(needle);
          if (idx === -1) continue;
          const start = Math.max(0, idx - 38);
          const end = Math.min(page.plainText.length, idx + needle.length + 52);
          const snippet = `${start > 0 ? '…' : ''}${page.plainText.slice(start, end).trim()}${end < page.plainText.length ? '…' : ''}`;
          matches.push({ pageNumber: page.pageNumber, snippet, rects: [] });
        }
      }

      setSearchMatches(matches);
      if (matches.length > 0) {
        setActiveMatchIdx(0);
        setCurrentPage(matches[0].pageNumber);
        showToast(`Found matches on ${matches.length} page(s).`);
      } else {
        setActiveMatchIdx(-1);
        showToast('No matching text found in this document.');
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
    if (!pdfProxy || !viewportRef.current) return;
    const page = await pdfProxy.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const availW = viewportRef.current.clientWidth - 64;
    const divisor = layout === 'double' ? vp.width * 2 + 20 : vp.width;
    setScale(Math.max(0.5, Math.min(2.4, Number((availW / divisor).toFixed(2)))));
  }, [pdfProxy, currentPage, layout]);

  const handleFitPage = useCallback(async () => {
    if (!pdfProxy || !viewportRef.current) return;
    const page = await pdfProxy.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const availH = viewportRef.current.clientHeight - 56;
    const availW = viewportRef.current.clientWidth - 64;
    const ratio = Math.min(availH / vp.height, availW / (layout === 'double' ? vp.width * 2 + 20 : vp.width));
    setScale(Math.max(0.5, Math.min(2.2, Number(ratio.toFixed(2)))));
  }, [pdfProxy, currentPage, layout]);

  const handleCopyPageText = useCallback(async () => {
    const cached = pageTextCacheRef.current.get(currentPage);
    if (!cached || !cached.trim()) {
      showToast('No selectable text on this page.');
      return;
    }
    try {
      await navigator.clipboard.writeText(cached);
      showToast(`Copied text from page ${currentPage}.`);
    } catch {
      showToast('Clipboard access blocked.');
    }
  }, [currentPage, showToast]);

  const handleToggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.requestFullscreen?.().catch(() => undefined);
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => undefined);
      }
      return next;
    });
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleToggleOriginalDark();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && route === 'reader' && activeDoc) {
        e.preventDefault();
        handleToggleBookmark();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && route === 'reader') {
        e.preventDefault();
        setIsSearchOpen(true);
        return;
      }
      if (e.key === 'F11' && route === 'reader') {
        e.preventDefault();
        handleToggleFullscreen();
        return;
      }
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        return;
      }

      if (inInput || route !== 'reader' || totalPages === 0) return;

      const step = layout === 'double' ? 2 : 1;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPage((p) => Math.min(totalPages, p + step));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPage((p) => Math.max(1, p - step));
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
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
    handleToggleOriginalDark,
    handleToggleBookmark,
    handleToggleFullscreen,
  ]);

  const isPageBookmarked = activeDoc
    ? state.bookmarks.some((b) => b.docId === activeDoc.id && b.pageNumber === currentPage)
    : false;

  const progressPct = totalPages > 0 ? Math.round((currentPage / totalPages) * 100) : 0;
  const activeModeLabel = COLOR_MODE_META.find((m) => m.id === state.appearance.mode)?.label ?? 'Original';

  const getMatchRectsForPage = (pageNum: number) =>
    searchMatches.find((m) => m.pageNumber === pageNum)?.rects ?? [];

  const handleOpenReaderTab = () => {
    if (activeDoc && hasActiveDocument) {
      setRoute('reader');
    } else if (state.documents[0]) {
      handleOpenDocument(state.documents[0]);
    }
  };

  return (
    <div className="h-screen w-full flex flex-col bg-[#F4F6F9] dark:bg-[#0D1015] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Hidden native pickers (PDF, EPUB, CBZ, FB2, TXT, Markdown) */}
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

      {/* Strict 3-Zone Top Bar */}
      {!isFullscreen && (
        <header className="shrink-0 h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151C] flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setRoute('library')}
            className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            FolioReader
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium">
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
                    ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Open Book
            </button>
          </div>
        </header>
      )}

      {/* Error banner */}
      {errorBanner && (
        <div className="shrink-0 px-6 py-2.5 bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-900 flex items-center justify-between text-xs text-rose-800 dark:text-rose-200">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="p-1 hover:opacity-75 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Routes */}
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
        <div className="flex-1 flex flex-col min-h-0">
          {/* Reader Toolbar */}
          <div className="shrink-0 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={!hasActiveDocument || currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - (layout === 'double' ? 2 : 1)))}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = parseInt(pageInput, 10);
                  if (totalPages > 0 && !Number.isNaN(num)) {
                    setCurrentPage(Math.max(1, Math.min(totalPages, num)));
                  }
                }}
                className="flex items-center gap-1.5 text-xs"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  className="w-12 text-center font-mono tabular-nums py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  aria-label="Current page number"
                />
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  / {totalPages > 0 ? totalPages : '—'}
                </span>
              </form>
              <button
                type="button"
                disabled={!hasActiveDocument || currentPage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) =>
                    totalPages > 0 ? Math.min(totalPages, p + (layout === 'double' ? 2 : 1)) : p
                  )
                }
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                title="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {state.toolbar.showZoom && (
                <div className="flex items-center gap-1 pl-2 ml-2 border-l border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Zoom out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-mono tabular-nums w-11 text-center">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))))}
                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Zoom in"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleFitWidth}
                    className="px-2 py-1 text-xs rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    Fit Width
                  </button>
                  <button
                    type="button"
                    onClick={handleFitPage}
                    className="px-2 py-1 text-xs rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    Fit Page
                  </button>
                </div>
              )}

              {state.toolbar.showAutoScroll && (
                <div className="hidden xl:flex items-center gap-1.5 pl-2 ml-2 border-l border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setScrollDir(1)}
                    className={`p-1.5 rounded-md cursor-pointer ${
                      scrollDir === 1
                        ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    title="Auto-scroll forward"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScrollDir(-1)}
                    className={`p-1.5 rounded-md cursor-pointer ${
                      scrollDir === -1
                        ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    title="Auto-scroll reverse"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setScrollDir(0)}
                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Stop auto-scroll"
                  >
                    <Square className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={12}
                    max={160}
                    step={4}
                    value={state.autoScrollSpeed}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, autoScrollSpeed: Number(e.target.value) }))
                    }
                    className="w-20 accent-blue-600 cursor-pointer"
                    title="Auto-scroll speed"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleOriginalDark}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                title="Toggle Original / Dark (Ctrl+D)"
              >
                <SunMoon className="w-3.5 h-3.5" />
                {activeModeLabel}
              </button>

              {state.toolbar.showLayout && (
                <button
                  type="button"
                  onClick={() => setLayout((l) => (l === 'single' ? 'double' : 'single'))}
                  className={`p-1.5 rounded-md border cursor-pointer ${
                    layout === 'double'
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Toggle Single / Two-page view"
                >
                  <Columns2 className="w-4 h-4" />
                </button>
              )}

              {state.toolbar.showBookmark && (
                <button
                  type="button"
                  onClick={handleToggleBookmark}
                  className={`p-1.5 rounded-md border cursor-pointer ${
                    isPageBookmarked
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Bookmark page (Ctrl+B)"
                >
                  <Bookmark className={`w-4 h-4 ${isPageBookmarked ? 'fill-current' : ''}`} />
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyPageText}
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Copy page text"
              >
                <Copy className="w-4 h-4" />
              </button>

              {state.toolbar.showSearch && (
                <button
                  type="button"
                  onClick={() => setIsSearchOpen((v) => !v)}
                  className={`p-1.5 rounded-md border cursor-pointer ${
                    isSearchOpen
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Search PDF (Ctrl+F)"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsAppearanceOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  isAppearanceOpen
                    ? 'bg-blue-700 text-white hover:bg-blue-800'
                    : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Appearance
              </button>

              {state.toolbar.showFullscreen && (
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Fullscreen (F11)"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          {/* Search Bar */}
          {isSearchOpen && (
            <div className="shrink-0 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#10141C] flex flex-wrap items-center gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearch();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search words or phrases in PDF..."
                  className="w-64 px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                >
                  {searching ? 'Searching…' : 'Find'}
                </button>
              </form>

              {searchMatches.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {activeMatchIdx + 1} / {searchMatches.length} pages
                  </span>
                  <button
                    type="button"
                    onClick={() => moveSearchHit(-1)}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSearchHit(1)}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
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
                className="ml-auto p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Close search"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Main Reader Workspace */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <div
              ref={viewportRef}
              className="flex-1 overflow-auto bg-[#E5E9F0] dark:bg-[#0B0D12] p-6 lg:p-8"
            >
              {loadingDoc ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-600 dark:text-slate-400">
                  Loading document…
                </div>
              ) : !hasActiveDocument ? (
                <div className="h-full flex flex-col items-center justify-center gap-4 text-center max-w-md mx-auto">
                  <BookOpen className="w-10 h-10 text-slate-400" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Open a PDF, EPUB, CBZ, FB2, TXT, or Markdown book from your computer or choose one from your study library.
                  </p>
                  <button
                    type="button"
                    onClick={() => setRoute('library')}
                    className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white cursor-pointer"
                  >
                    Go to Library
                  </button>
                </div>
              ) : pdfProxy ? (
                <div className="flex items-start justify-center gap-5 min-w-fit">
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
                <div className="flex items-start justify-center gap-5 min-w-fit">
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
              />
            )}
          </div>
        </div>
      )}

      {/* Quiet Footer with Progress & App Theme Toggle */}
      {!isFullscreen && (
        <footer className="shrink-0 h-9 px-6 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151C] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3 min-w-0 truncate">
            {toast ? (
              <span className="text-slate-800 dark:text-slate-200 font-medium">{toast}</span>
            ) : route === 'reader' && activeDoc && totalPages > 0 ? (
              <span className="truncate">
                {activeDoc.name} · Page {currentPage} of {totalPages} · {progressPct}% · {activeModeLabel}
              </span>
            ) : (
              <span>FolioReader · PDF, EPUB, CBZ, FB2, TXT &amp; Markdown Study Reader</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setState((prev) => ({ ...prev, isDarkTheme: !prev.isDarkTheme }))}
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {state.isDarkTheme ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {state.isDarkTheme ? 'Light Theme' : 'Dark Theme'}
          </button>
        </footer>
      )}
    </div>
  );
}
