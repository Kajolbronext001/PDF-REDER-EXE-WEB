import { BookOpen, Bookmark, Trash2 } from 'lucide-react';
import type { BookmarkItem, HistoryEntry, LibraryDocument } from '../types/reader';

interface HistoryViewProps {
  history: HistoryEntry[];
  bookmarks: BookmarkItem[];
  documents: LibraryDocument[];
  onOpenDocument: (doc: LibraryDocument, page?: number) => void;
  onClearHistory: () => void;
  onDeleteBookmark: (id: string) => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function HistoryView({
  history,
  bookmarks,
  documents,
  onOpenDocument,
  onClearHistory,
  onDeleteBookmark,
}: HistoryViewProps) {
  return (
    <main className="flex-1 overflow-y-auto px-6 lg:px-10 py-8">
      <div className="max-w-[1040px] mx-auto space-y-10">
        {/* Reading History */}
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Reading History & Bookmarks
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Resume any session from the exact page where you stopped.
              </p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Clear History
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Last Opened</th>
                  <th className="px-4 py-3 text-right">Last Read Page</th>
                  <th className="px-4 py-3 text-right">Progress</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      No reading sessions recorded yet. Open a PDF to begin tracking progress.
                    </td>
                  </tr>
                ) : (
                  history.map((entry) => {
                    const doc = documents.find((d) => d.id === entry.docId);
                    const pct = entry.pageCount > 0 ? Math.min(100, Math.round((entry.lastPage / entry.pageCount) * 100)) : 0;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          {entry.docName}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(entry.openedAt)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200">
                          Page {entry.lastPage} / {entry.pageCount || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                          {pct}%
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={!doc}
                            onClick={() => doc && onOpenDocument(doc, entry.lastPage)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 disabled:opacity-40 cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            Resume
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bookmark Library */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Bookmark Library</h2>
          {bookmarks.length === 0 ? (
            <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] text-center text-sm text-slate-500 dark:text-slate-400">
              No bookmarks saved yet. Press <span className="font-mono">Ctrl+B</span> while reading to bookmark any page.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {bookmarks.map((bm) => {
                const doc = documents.find((d) => d.id === bm.docId);
                return (
                  <div
                    key={bm.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Bookmark className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          title="Delete bookmark"
                          className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 line-clamp-2">
                        {bm.docName}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        Page {bm.pageNumber} · {formatDateTime(bm.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!doc}
                      onClick={() => doc && onOpenDocument(doc, bm.pageNumber)}
                      className="w-full py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 text-xs font-medium disabled:opacity-40 cursor-pointer"
                    >
                      Jump to Page {bm.pageNumber}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
