import { useMemo, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  FolderPlus,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookmarkItem, LibraryDocument, LibraryFolder } from '../types/reader';
import { ShortcutButton } from './ShortcutButton';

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
  if (!iso) return 'New';
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
  const [shelfView, setShelfView] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState('');

  const continueReading = useMemo(
    () =>
      [...documents]
        .filter((d) => d.lastOpenedAt)
        .sort((a, b) => new Date(b.lastOpenedAt!).getTime() - new Date(a.lastOpenedAt!).getTime())
        .slice(0, 3),
    [documents]
  );

  const recentBooks = useMemo(
    () =>
      [...documents]
        .filter((d) => d.lastOpenedAt)
        .sort((a, b) => new Date(b.lastOpenedAt!).getTime() - new Date(a.lastOpenedAt!).getTime())
        .slice(0, 6),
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

  return (
    <div className="flex flex-1 min-h-0">
      {/* Slim Frosted Left Sidebar */}
      <aside className="hidden lg:flex w-[216px] shrink-0 flex-col border-r border-sky-400/20 glass-panel px-3 py-3.5 overflow-y-auto">
        <div className="space-y-1">
          <div className="px-2 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Book Shelf
          </div>
          {(
            [
              ['all', 'All Books', documents.length],
              ['recent', 'Recent Books', recentBooks.length],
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
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer whitespace-nowrap ${
                filter === id && selectedFolderId === 'all'
                  ? 'neon-btn-active font-medium text-sky-800 dark:text-sky-200'
                  : 'border border-transparent text-slate-700 dark:text-slate-300 hover:border-sky-400/40'
              }`}
            >
              <span>{label}</span>
              <span className="text-[11px] font-mono tabular-nums opacity-75">{count}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-1.5">
          <div className="px-2 flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Folders</span>
            <div className="flex items-center gap-1">
              <ShortcutButton
                label="Add Folder"
                tooltipPosition="bottom"
                onClick={onAddFolder}
                className="p-1"
              >
                <FolderPlus className="w-3 h-3" />
              </ShortcutButton>
              <ShortcutButton
                label="Refresh Folders"
                tooltipPosition="bottom"
                onClick={onRefreshFolders}
                className="p-1"
              >
                <RefreshCw className="w-3 h-3" />
              </ShortcutButton>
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
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                    active
                      ? 'neon-btn-active text-sky-800 dark:text-sky-200'
                      : 'border border-transparent hover:border-sky-400/35 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-medium truncate">{folder.name}</div>
                  <div className="text-[10.5px] opacity-70 tabular-nums">
                    {folder.pdfCount} files
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 space-y-1.5">
          <div className="px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">Bookmarks</div>
          {bookmarks.length === 0 ? (
            <p className="px-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Press <span className="font-mono">B</span> while reading to save a page.
            </p>
          ) : (
            <div className="space-y-1">
              {bookmarks.slice(0, 7).map((bm) => {
                const targetDoc = documents.find((d) => d.id === bm.docId);
                return (
                  <div
                    key={bm.id}
                    className="group flex items-start justify-between gap-1 px-2 py-1 rounded-lg hover:bg-sky-500/10"
                  >
                    <button
                      type="button"
                      onClick={() => targetDoc && onOpenDocument(targetDoc, bm.pageNumber)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-[11.5px] font-medium text-slate-800 dark:text-slate-200 truncate">
                        {bm.docName}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Page {bm.pageNumber}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(bm.id)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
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

      {/* Main Content Canvas */}
      <main className="flex-1 overflow-y-auto px-5 lg:px-8 py-5">
        <div className="max-w-[1180px] mx-auto space-y-6">
          {/* Compact Top Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-sky-400/20">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                Study Library
              </h1>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                {documents.length} books · {bookmarks.length} bookmarks · {totalPagesReadToday} pages read · PDF, EPUB, CBZ, FB2, TXT, MD
              </p>
            </div>

            <div className="flex items-center gap-2">
              <ShortcutButton
                label="Add Folder"
                tooltipPosition="bottom"
                onClick={onAddFolder}
                className="px-2.5 py-1.5 text-xs gap-1.5"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Folder
              </ShortcutButton>
              <ShortcutButton
                label="Refresh Library"
                tooltipPosition="bottom"
                onClick={onRefreshFolders}
                className="px-2.5 py-1.5 text-xs gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </ShortcutButton>
              <ShortcutButton
                primary
                label="Open PDF or Book"
                shortcut="Ctrl+O"
                tooltipPosition="bottom"
                onClick={onOpenFilePicker}
                className="px-3 py-1.5 text-xs font-medium gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Open
              </ShortcutButton>
            </div>
          </div>

          {/* Continue Reading */}
          {continueReading.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200 tracking-wide">
                Continue Reading
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
                {continueReading.map((doc) => {
                  const pct = doc.pageCount > 0 ? Math.min(100, Math.round((doc.lastPage / doc.pageCount) * 100)) : 0;
                  return (
                    <div
                      key={doc.id}
                      className="glass-panel rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {(doc.format || 'pdf').toUpperCase()} · {formatDate(doc.lastOpenedAt)}
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                          {doc.name}
                        </h3>
                        <div className="text-[11px] font-mono tabular-nums text-sky-700 dark:text-sky-300 mt-0.5">
                          Page {doc.lastPage}/{doc.pageCount || '—'} · {pct}%
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className="h-1 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc, doc.lastPage)}
                          className="w-full neon-btn-primary py-1.5 rounded-lg text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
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

          {/* Recent Books Strip */}
          {recentBooks.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200 tracking-wide">
                Recent Books
              </h2>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {recentBooks.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onOpenDocument(doc, doc.lastPage)}
                    className="neon-btn glass-panel rounded-lg px-3 py-2 text-left shrink-0 w-48 cursor-pointer"
                  >
                    <div className="text-[10px] font-mono uppercase text-sky-600 dark:text-sky-300">
                      {doc.format || 'pdf'} · p.{doc.lastPage}
                    </div>
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {doc.name}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Book Shelf (Grid or List) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200 tracking-wide">
                Book Shelf
              </h2>

              <div className="flex items-center gap-2">
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search books..."
                    className="w-full pl-8 pr-2.5 py-1 text-xs rounded-lg border border-sky-400/35 bg-white/75 dark:bg-slate-900/65 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                  />
                </div>

                <ShortcutButton
                  label="Grid Shelf"
                  active={shelfView === 'grid'}
                  tooltipPosition="bottom"
                  onClick={() => setShelfView('grid')}
                  className="p-1.5"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </ShortcutButton>
                <ShortcutButton
                  label="List View"
                  active={shelfView === 'list'}
                  tooltipPosition="bottom"
                  onClick={() => setShelfView('list')}
                  className="p-1.5"
                >
                  <List className="w-3.5 h-3.5" />
                </ShortcutButton>
              </div>
            </div>

            {visibleDocuments.length === 0 ? (
              <div className="glass-panel rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No books found. Click Open to import PDF, EPUB, CBZ, FB2, TXT, or Markdown files.
              </div>
            ) : shelfView === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {visibleDocuments.map((doc) => {
                  const pct = doc.pageCount > 0 ? Math.min(100, Math.round((doc.lastPage / doc.pageCount) * 100)) : 0;
                  const bmCount = bookmarks.filter((b) => b.docId === doc.id).length;
                  return (
                    <div
                      key={doc.id}
                      className="glass-panel rounded-xl p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-mono uppercase text-sky-700 dark:text-sky-300">
                            {doc.format || 'pdf'} · {formatBytes(doc.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(doc.id)}
                            className={`p-1 rounded hover:bg-sky-500/15 cursor-pointer ${
                              doc.isFavorite ? 'text-amber-500' : 'text-slate-400'
                            }`}
                            title="Favourite"
                          >
                            <Star className={`w-3.5 h-3.5 ${doc.isFavorite ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc, doc.lastPage)}
                          className="text-left block w-full cursor-pointer group"
                        >
                          <h3 className="text-[13px] font-semibold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-300 line-clamp-2 leading-snug">
                            {doc.name}
                          </h3>
                        </button>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <span>{doc.pageCount || '—'}p</span>
                          <span>·</span>
                          <span>{pct}%</span>
                          {bmCount > 0 && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Bookmark className="w-3 h-3" /> {bmCount}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc, doc.lastPage)}
                          className="neon-btn flex-1 py-1 rounded-md text-[11.5px] font-medium cursor-pointer"
                        >
                          Read
                        </button>
                        {!doc.isSample && (
                          <button
                            type="button"
                            onClick={() => onRemoveDocument(doc.id)}
                            className="neon-btn p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="glass-panel rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-sky-400/20 text-slate-500 dark:text-slate-400">
                      <th className="px-3.5 py-2.5">Title</th>
                      <th className="px-3.5 py-2.5">Format</th>
                      <th className="px-3.5 py-2.5 text-right">Pages</th>
                      <th className="px-3.5 py-2.5 text-right">Progress</th>
                      <th className="px-3.5 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-400/10">
                    {visibleDocuments.map((doc) => {
                      const pct = doc.pageCount > 0 ? Math.min(100, Math.round((doc.lastPage / doc.pageCount) * 100)) : 0;
                      return (
                        <tr key={doc.id} className="hover:bg-sky-500/5">
                          <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-slate-100">
                            <button
                              type="button"
                              onClick={() => onOpenDocument(doc, doc.lastPage)}
                              className="hover:text-sky-600 dark:hover:text-sky-300 cursor-pointer text-left"
                            >
                              {doc.name}
                            </button>
                          </td>
                          <td className="px-3.5 py-2 font-mono uppercase text-[11px] text-sky-700 dark:text-sky-300">
                            {doc.format || 'pdf'}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums">{doc.pageCount || '—'}</td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums">{pct}%</td>
                          <td className="px-3.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenDocument(doc, doc.lastPage)}
                              className="neon-btn px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
