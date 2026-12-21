export type PdfColorMode =
  | 'original'
  | 'dark'
  | 'fullInversion'
  | 'sepia'
  | 'grayscale'
  | 'eyeComfort'
  | 'custom';

export type PageViewLayout = 'single' | 'double';

export type AppRoute = 'library' | 'reader' | 'history' | 'windows';

export interface AppearanceSettings {
  mode: PdfColorMode;
  intensity: number; // 0..1
  warmth: number; // 0..1
  brightness: number; // 0.5..1.6
  contrast: number; // 0.5..1.8
  saturation: number; // 0..2
  customBackgroundHex: string;
  customForegroundHex: string;
  customInvertFirst: boolean;
}

export interface ToolbarConfig {
  showZoom: boolean;
  showAutoScroll: boolean;
  showLayout: boolean;
  showBookmark: boolean;
  showSearch: boolean;
  showFullscreen: boolean;
}

export interface LibraryFolder {
  id: string;
  name: string;
  pdfCount: number;
  lastScannedAt: string;
  hasNativeHandle?: boolean;
}

export type BookFormat = 'pdf' | 'epub' | 'cbz' | 'fb2' | 'txt' | 'md';

export interface LibraryDocument {
  id: string;
  name: string;
  fileName: string;
  format?: BookFormat;
  folderId: string;
  folderName: string;
  sizeBytes: number;
  pageCount: number;
  lastPage: number;
  lastOpenedAt: string | null;
  addedAt: string;
  isFavorite: boolean;
  isSample?: boolean;
  sampleKey?: 'optics' | 'architecture';
  subjectLabel?: string;
}

export interface BookmarkItem {
  id: string;
  docId: string;
  docName: string;
  pageNumber: number;
  label: string;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  docId: string;
  docName: string;
  lastPage: number;
  pageCount: number;
  openedAt: string;
}

export interface SearchRect {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  width: number; // 0..1 normalized
  height: number; // 0..1 normalized
}

export interface SearchMatch {
  pageNumber: number;
  snippet: string;
  rects: SearchRect[];
}

export interface WpfFileEntry {
  path: string;
  size: number;
  content: string;
}

export interface PersistedReaderState {
  isDarkTheme: boolean;
  appearance: AppearanceSettings;
  toolbar: ToolbarConfig;
  autoScrollSpeed: number;
  folders: LibraryFolder[];
  documents: LibraryDocument[];
  bookmarks: BookmarkItem[];
  history: HistoryEntry[];
  totalPagesReadToday: number;
  totalMinutesRead: number;
}
