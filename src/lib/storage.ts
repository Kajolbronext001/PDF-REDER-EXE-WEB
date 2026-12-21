import type { PersistedReaderState } from '../types/reader';
import { DEFAULT_APPEARANCE } from './colorFilter';

const STATE_KEY = 'folioreader_state_v1';
const DB_NAME = 'folioreader_pdf_store';
const STORE_NAME = 'files';

export const DEFAULT_TOOLBAR = {
  showZoom: true,
  showAutoScroll: true,
  showLayout: true,
  showBookmark: true,
  showSearch: true,
  showFullscreen: true,
};

export function createInitialState(): PersistedReaderState {
  const now = new Date().toISOString();
  return {
    isDarkTheme: false,
    appearance: { ...DEFAULT_APPEARANCE },
    toolbar: { ...DEFAULT_TOOLBAR },
    autoScrollSpeed: 40,
    folders: [
      {
        id: 'folder-samples',
        name: 'Starter Study Shelf',
        pdfCount: 2,
        lastScannedAt: now,
      },
    ],
    documents: [
      {
        id: 'sample-optics',
        name: 'Optics & Light Refraction — Study Guide',
        fileName: 'Optics_and_Light_Refraction.pdf',
        folderId: 'folder-samples',
        folderName: 'Starter Study Shelf',
        sizeBytes: 0,
        pageCount: 4,
        lastPage: 1,
        lastOpenedAt: now,
        addedAt: now,
        isFavorite: true,
        isSample: true,
        sampleKey: 'optics',
        subjectLabel: 'Physics Textbook',
      },
      {
        id: 'sample-architecture',
        name: 'Classical Library Architecture — Monograph',
        fileName: 'Classical_Library_Architecture.pdf',
        folderId: 'folder-samples',
        folderName: 'Starter Study Shelf',
        sizeBytes: 0,
        pageCount: 3,
        lastPage: 1,
        lastOpenedAt: null,
        addedAt: now,
        isFavorite: false,
        isSample: true,
        sampleKey: 'architecture',
        subjectLabel: 'Architectural Plate',
      },
    ],
    bookmarks: [],
    history: [],
    totalPagesReadToday: 0,
    totalMinutesRead: 0,
  };
}

export function loadPersistedState(): PersistedReaderState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedReaderState>;
    const base = createInitialState();
    return {
      isDarkTheme: Boolean(parsed.isDarkTheme),
      appearance: { ...DEFAULT_APPEARANCE, ...(parsed.appearance ?? {}) },
      toolbar: { ...DEFAULT_TOOLBAR, ...(parsed.toolbar ?? {}) },
      autoScrollSpeed: typeof parsed.autoScrollSpeed === 'number' ? parsed.autoScrollSpeed : 40,
      folders: Array.isArray(parsed.folders) && parsed.folders.length > 0 ? parsed.folders : base.folders,
      documents: Array.isArray(parsed.documents) && parsed.documents.length > 0 ? parsed.documents : base.documents,
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      totalPagesReadToday: typeof parsed.totalPagesReadToday === 'number' ? parsed.totalPagesReadToday : 0,
      totalMinutesRead: typeof parsed.totalMinutesRead === 'number' ? parsed.totalMinutesRead : 0,
    };
  } catch {
    return createInitialState();
  }
}

export function savePersistedState(state: PersistedReaderState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function storePdfBytes(docId: string, bytes: ArrayBuffer): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(bytes.slice(0), docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // IndexedDB unavailable in restricted modes
  }
}

export async function loadPdfBytes(docId: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openDb();
    const result = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(docId);
      req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deletePdfBytes(docId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
