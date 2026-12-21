import { useMemo, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  FolderPlus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookmarkItem, LibraryDocument, LibraryFolder } from '../types/reader';

interface DashboardViewProps {
  documents: LibraryDocument[];
  folders: LibraryFolder[];
  bookmarks: BookmarkItem[];
  totalPagesReadToday: number;
  onOpenDocument: (doc: LibraryDocument, page?: number) => void;
  onToggleFavorite: (docId: string) => void;
  onRemoveDocument: (docId: string) => void;
  onOpenFilePicker: () => void;
  onAddFolder: () => void;
  onRefreshFolders: () => void;
  onDeleteBookmark: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return 'Built-in';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Not opened yet';
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

export function DashboardView({
  documents,
  folders,
  bookmarks,
  totalPagesReadToday,
  onOpenDocument,
  onToggleFavorite,
  onRemoveDocument,
  onOpenFilePicker,
  onAddFolder,
  onRefreshFolders,
  onDeleteBookmark,
}: DashboardViewProps) {
  const [filter, setFilter] = useState<'all' | 'recent' | 'favorites'>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [query, setQuery] = useState('');

  const continueReading = useMemo(
    () =>
      [...documents]
        .filter((d) => d.lastOpenedAt)
        .sort((a, b) => new Date(b.lastOpenedAt!).getTime() - new Date(a.lastOpenedAt!).getTime())
        .slice(0, 3),
    [documents]
  );

  const visibleDocuments = useMemo(() => {
    let list = [...documents];
    if (selectedFolderId !== 'all') {
      list = list.filter((d) => d.folderId === selectedFolderId);
    }
    if (filter === 'favorites') {
      list = list.filter((d) => d.isFavorite);
    } else if (filter === 'recent') {
      list.sort((a, b) => {
        const at = a.lastOpenedAt ? new Date(a.lastOpenedAt).getTime() : 0;
        const bt = b.lastOpenedAt ? new Date(b.lastOpenedAt).getTime() : 0;
        return bt - at;
      });
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (d) => d.name.toLowerCase().includes(q) || d.fileName.toLowerCase().includes(q)
      );
    }
    return list;
  }, [documents, selectedFolderId, filter, query]);

  const completedCount = documents.filter((d) => d.pageCount > 0 && d.lastPage >= d.pageCount).length;

  return (
    <div className="flex flex-1 min-h-0">
      {/* Left Library Sidebar */}
      <aside className="hidden lg:flex w-[256px] shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#12161E] px-4 py-5 overflow-y-auto">
        <div className="space-y-1">
          <div className="px-2 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">Library</div>
          {(
            [
              ['all', 'All PDFs', documents.length],
              ['recent', 'Recently Opened', documents.filter((d) => d.lastOpenedAt).length],
              ['favorites', 'Favourites', documents.filter((d) => d.isFavorite).length],
            ] as const
          ).map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                setSelectedFolderId('all');
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm transition-colors cursor-pointer whitespace-nowrap ${
                filter === id && selectedFolderId === 'all'
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span>{label}</span>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{count}</span>
            </button>
          ))}
        </div>

        <div className="mt-7 space-y-2">
          <div className="px-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Folders</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onAddFolder}
                title="Add PDF folder"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRefreshFolders}
                title="Refresh folders"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {folders.map((folder) => {
              const active = selectedFolderId === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolderId(active ? 'all' : folder.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-[13px] font-medium truncate">{folder.name}</div>
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {folder.pdfCount} {folder.pdfCount === 1 ? 'PDF' : 'PDFs'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-7 space-y-2">
          <div className="px-2 text-xs font-medium text-slate-500 dark:text-slate-400">Bookmarks</div>
          {bookmarks.length === 0 ? (
            <p className="px-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Save important pages while reading with Ctrl+B to jump back anytime.
            </p>
          ) : (
            <div className="space-y-1">
              {bookmarks.slice(0, 8).map((bm) => {
                const targetDoc = documents.find((d) => d.id === bm.docId);
                return (
                  <div
                    key={bm.id}
                    className="group flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800/70"
                  >
                    <button
                      type="button"
                      onClick={() => targetDoc && onOpenDocument(targetDoc, bm.pageNumber)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {bm.docName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Page {bm.pageNumber}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(bm.id)}
                      title="Remove bookmark"
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Dashboard Content */}
      <main className="flex-1 overflow-y-auto px-6 lg:px-10 py-8">
        <div className="max-w-[1080px] mx-auto space-y-8">
          {/* Header & Primary Controls */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Study Library
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                {documents.length} items indexed · {bookmarks.length} bookmarks · {totalPagesReadToday} pages read · {completedCount} finished
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Supports PDF, EPUB, CBZ, FB2, TXT, and Markdown (read-only)
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onAddFolder}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderPlus className="w-4 h-4" />
                Add Folder
              </button>
              <button
                type="button"
                onClick={onRefreshFolders}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
                Refresh
              </button>
              <button
                type="button"
                onClick={onOpenFilePicker}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                Open PDF / Book
              </button>
            </div>
          </div>

          {/* Continue Reading */}
          {continueReading.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Continue Reading</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
                {continueReading.map((doc) => {
                  const pct = doc.pageCount > 0 ? Math.min(100, Math.round((doc.lastPage / doc.pageCount) * 100)) : 0;
                  return (
                    <div
                      key={doc.id}
                      className="flex flex-col justify-between p-5 rounded-xl bg-white dark:bg-[#141821] border border-slate-200 dark:border-slate-800"
                    >
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {doc.subjectLabel || doc.folderName} · {formatDate(doc.lastOpenedAt)}
                        </div>
                        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-50 mt-1.5 leading-snug">
                          {doc.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                          Page {doc.lastPage} of {doc.pageCount} · {pct}%
                        </p>
                      </div>

                      <div className="mt-5 space-y-3">
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc, doc.lastPage)}
                          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer whitespace-nowrap"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Resume Page {doc.lastPage}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Library Table with Live Search */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 w-fit">
                {(
                  [
                    ['all', 'All'],
                    ['recent', 'Recent'],
                    ['favorites', 'Favourites'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      filter === id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search PDFs and books..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141821] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141821] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="px-4 py-3">Document</th>
                    <th className="px-4 py-3">Folder</th>
                    <th className="px-4 py-3 text-right">Pages</th>
                    <th className="px-4 py-3 text-right">Progress</th>
                    <th className="px-4 py-3 text-right">Size</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {visibleDocuments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                        No files match your current filter. Click Open PDF / Book or Add Folder to import PDF, EPUB, CBZ, FB2, TXT, or MD files.
                      </td>
                    </tr>
                  ) : (
                    visibleDocuments.map((doc) => {
                      const pct = doc.pageCount > 0 ? Math.min(100, Math.round((doc.lastPage / doc.pageCount) * 100)) : 0;
                      const bmCount = bookmarks.filter((b) => b.docId === doc.id).length;
                      return (
                        <tr
                          key={doc.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => onOpenDocument(doc, doc.lastPage)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400">
                                {doc.name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                                <span className="font-mono uppercase">{doc.format || 'pdf'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{doc.fileName}</span>
                                {bmCount > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <Bookmark className="w-3 h-3" /> {bmCount}
                                    </span>
                                  </>
                                )}
                              </div>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {doc.folderName}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                            {doc.pageCount || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                            {doc.lastPage}/{doc.pageCount || '—'} · {pct}%
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatBytes(doc.sizeBytes)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onToggleFavorite(doc.id)}
                                title={doc.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
                                className={`p-1.5 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer ${
                                  doc.isFavorite
                                    ? 'text-amber-500'
                                    : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                                }`}
                              >
                                <Star className={`w-4 h-4 ${doc.isFavorite ? 'fill-current' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenDocument(doc, doc.lastPage)}
                                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-blue-300 text-slate-800 dark:text-slate-200 cursor-pointer"
                              >
                                Open
                              </button>
                              {!doc.isSample && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveDocument(doc.id)}
                                  title="Remove from library"
                                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
