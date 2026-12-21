import JSZip from 'jszip';
import type { BookFormat } from '../types/reader';

export type BookBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'divider' };

export interface BookPageData {
  pageNumber: number;
  title?: string;
  blocks: BookBlock[];
  /** Present for scanned/comic archive pages (.cbz) rendered on pixel canvas */
  canvasImageUrl?: string;
  plainText: string;
}

export interface ParsedBook {
  format: Exclude<BookFormat, 'pdf'>;
  title: string;
  pages: BookPageData[];
  /** Track object URLs to revoke cleanly when closing the book */
  objectUrls: string[];
}

export function detectBookFormat(fileName: string): BookFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.cbz')) return 'cbz';
  if (lower.endsWith('.fb2')) return 'fb2';
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  return null;
}

export const SUPPORTED_EXTENSIONS_LABEL = '.pdf, .epub, .cbz, .fb2, .txt, .md';
export const FILE_INPUT_ACCEPT = '.pdf,.epub,.cbz,.fb2,.txt,.md,.markdown,application/pdf,application/epub+zip,text/plain,text/markdown';

function resolveRelativePath(basePath: string, relative: string): string {
  const baseParts = basePath.split('/').slice(0, -1);
  const relParts = relative.split('#')[0].split('/');
  for (const part of relParts) {
    if (!part || part === '.') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

function guessMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function chunkTextIntoPages(text: string, format: 'txt' | 'md', fallbackTitle: string): ParsedBook {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawParagraphs = normalized.split(/\n{2,}/);
  const allBlocks: BookBlock[] = [];

  for (const raw of rawParagraphs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (format === 'md') {
      if (/^#{1,6}\s+/.test(trimmed)) {
        const match = trimmed.match(/^(#{1,6})\s+([\s\S]+)$/);
        if (match) {
          allBlocks.push({ type: 'heading', level: match[1].length, text: match[2].trim() });
          continue;
        }
      }
      if (/^([-*_]){3,}$/.test(trimmed)) {
        allBlocks.push({ type: 'divider' });
        continue;
      }
      if (trimmed.startsWith('>')) {
        allBlocks.push({
          type: 'quote',
          text: trimmed
            .split('\n')
            .map((l) => l.replace(/^>\s?/, ''))
            .join(' ')
            .trim(),
        });
        continue;
      }
    }

    const singleLine = trimmed.replace(/\n+/g, ' ');
    // Heuristic heading detection for plain TXT chapter lines
    if (
      format === 'txt' &&
      singleLine.length < 72 &&
      /^(chapter\s+\d+|part\s+\d+|section\s+\d+|contents|preface|epilogue)/i.test(singleLine)
    ) {
      allBlocks.push({ type: 'heading', level: 2, text: singleLine });
    } else {
      allBlocks.push({ type: 'paragraph', text: singleLine });
    }
  }

  const pages: BookPageData[] = [];
  const TARGET_CHARS_PER_PAGE = 1850;
  let currentBlocks: BookBlock[] = [];
  let charCount = 0;

  for (const block of allBlocks) {
    const blockLen = 'text' in block ? block.text.length : 40;
    if (currentBlocks.length > 0 && charCount + blockLen > TARGET_CHARS_PER_PAGE) {
      pages.push({
        pageNumber: pages.length + 1,
        blocks: currentBlocks,
        plainText: currentBlocks.map((b) => ('text' in b ? b.text : '')).join(' '),
      });
      currentBlocks = [];
      charCount = 0;
    }
    currentBlocks.push(block);
    charCount += blockLen;
  }

  if (currentBlocks.length > 0 || pages.length === 0) {
    pages.push({
      pageNumber: pages.length + 1,
      blocks:
        currentBlocks.length > 0
          ? currentBlocks
          : [{ type: 'paragraph', text: 'This document contains no readable text.' }],
      plainText: currentBlocks.map((b) => ('text' in b ? b.text : '')).join(' '),
    });
  }

  return { format, title: fallbackTitle, pages, objectUrls: [] };
}

function extractBlocksFromDom(
  node: Node,
  out: BookBlock[],
  imageResolver?: (src: string) => string | null
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  const el = node as Element;
  const tag = el.localName.toLowerCase();

  if (['script', 'style', 'head', 'title', 'meta', 'link', 'nav'].includes(tag)) return;

  if (/^h[1-6]$/.test(tag)) {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) out.push({ type: 'heading', level: Number(tag[1]), text: txt });
    return;
  }

  if (tag === 'img' || tag === 'image') {
    const rawSrc =
      el.getAttribute('src') ||
      el.getAttribute('xlink:href') ||
      el.getAttribute('href') ||
      '';
    const resolved = imageResolver ? imageResolver(rawSrc) : rawSrc;
    if (resolved) {
      out.push({ type: 'image', src: resolved, alt: el.getAttribute('alt') || 'Book illustration' });
    }
    return;
  }

  if (tag === 'blockquote' || tag === 'epigraph' || tag === 'cite') {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) out.push({ type: 'quote', text: txt });
    return;
  }

  if (tag === 'hr') {
    out.push({ type: 'divider' });
    return;
  }

  if (tag === 'p' || tag === 'li') {
    // Emit nested images if present inside paragraph
    const imgs = el.querySelectorAll('img, image');
    if (imgs.length > 0) {
      imgs.forEach((img) => extractBlocksFromDom(img, out, imageResolver));
    }
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) {
      out.push({ type: 'paragraph', text: tag === 'li' ? `• ${txt}` : txt });
    }
    return;
  }

  for (const child of Array.from(el.childNodes)) {
    extractBlocksFromDom(child, out, imageResolver);
  }
}

async function parseEpub(bytes: ArrayBuffer, fallbackTitle: string): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(bytes);
  const objectUrls: string[] = [];

  const containerXml = await zip.file('META-INF/container.xml')?.async('string');
  if (!containerXml) {
    throw new Error('Invalid EPUB: missing META-INF/container.xml');
  }

  const domParser = new DOMParser();
  const containerDoc = domParser.parseFromString(containerXml, 'application/xml');
  const opfPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Invalid EPUB: rootfile path not found');
  }

  const opfXml = await zip.file(opfPath)?.async('string');
  if (!opfXml) {
    throw new Error('Invalid EPUB: package OPF file missing');
  }

  const opfDoc = domParser.parseFromString(opfXml, 'application/xml');
  const title =
    opfDoc.querySelector('title')?.textContent?.trim() || fallbackTitle;

  const manifest = new Map<string, { href: string; mediaType: string }>();
  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    const mediaType = item.getAttribute('media-type') || '';
    if (id && href) manifest.set(id, { href: decodeURIComponent(href), mediaType });
  });

  const spineIds: string[] = [];
  opfDoc.querySelectorAll('spine > itemref').forEach((ref) => {
    const idref = ref.getAttribute('idref');
    if (idref) spineIds.push(idref);
  });

  // Cache decoded image URLs lazily per archive path
  const imageUrlCache = new Map<string, string>();
  const getImageUrl = async (resolvedPath: string): Promise<string | null> => {
    if (imageUrlCache.has(resolvedPath)) return imageUrlCache.get(resolvedPath)!;
    const entry = zip.file(resolvedPath);
    if (!entry) return null;
    const blob = await entry.async('blob');
    const typed = new Blob([blob], { type: guessMimeType(resolvedPath) });
    const url = URL.createObjectURL(typed);
    objectUrls.push(url);
    imageUrlCache.set(resolvedPath, url);
    return url;
  };

  const pages: BookPageData[] = [];

  for (const id of spineIds) {
    const item = manifest.get(id);
    if (!item) continue;
    const chapterPath = resolveRelativePath(opfPath, item.href);
    const xhtml = await zip.file(chapterPath)?.async('string');
    if (!xhtml) continue;

    // Pre-resolve image tags inside this chapter
    const chapDoc = domParser.parseFromString(xhtml, 'text/html');
    const resolvedMap = new Map<string, string>();
    const imgEls = Array.from(chapDoc.querySelectorAll('img, image'));
    for (const imgEl of imgEls) {
      const rawSrc =
        imgEl.getAttribute('src') ||
        imgEl.getAttribute('xlink:href') ||
        imgEl.getAttribute('href') ||
        '';
      if (!rawSrc || rawSrc.startsWith('data:') || /^https?:\/\//i.test(rawSrc)) continue;
      const fullPath = resolveRelativePath(chapterPath, decodeURIComponent(rawSrc));
      const url = await getImageUrl(fullPath);
      if (url) resolvedMap.set(rawSrc, url);
    }

    const blocks: BookBlock[] = [];
    extractBlocksFromDom(chapDoc.body || chapDoc.documentElement, blocks, (src) => {
      if (src.startsWith('data:')) return src;
      return resolvedMap.get(src) || null;
    });

    if (blocks.length === 0) continue;

    const chapterHeading = blocks.find((b) => b.type === 'heading');
    const plainText = blocks.map((b) => ('text' in b ? b.text : '')).join(' ');

    // Split very long chapters into comfortable readable pages (~2400 chars)
    let pageBlocks: BookBlock[] = [];
    let chars = 0;
    let partIdx = 0;
    for (const b of blocks) {
      const len = 'text' in b ? b.text.length : 180;
      if (pageBlocks.length > 0 && chars + len > 2400) {
        pages.push({
          pageNumber: pages.length + 1,
          title: chapterHeading && partIdx === 0 && 'text' in chapterHeading ? chapterHeading.text : undefined,
          blocks: pageBlocks,
          plainText: pageBlocks.map((pb) => ('text' in pb ? pb.text : '')).join(' '),
        });
        pageBlocks = [];
        chars = 0;
        partIdx++;
      }
      pageBlocks.push(b);
      chars += len;
    }

    if (pageBlocks.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        title: chapterHeading && partIdx === 0 && 'text' in chapterHeading ? chapterHeading.text : undefined,
        blocks: pageBlocks,
        plainText: pageBlocks.map((pb) => ('text' in pb ? pb.text : '')).join(' ') || plainText,
      });
    }
  }

  if (pages.length === 0) {
    throw new Error('This EPUB did not contain any readable chapters.');
  }

  return { format: 'epub', title, pages, objectUrls };
}

async function parseCbz(bytes: ArrayBuffer, fallbackTitle: string): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(bytes);
  const objectUrls: string[] = [];

  const imageEntries = Object.values(zip.files)
    .filter((f) => !f.dir && /\.(jpe?g|png|webp|gif)$/i.test(f.name) && !f.name.includes('__MACOSX'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  if (imageEntries.length === 0) {
    throw new Error('No page images (.jpg, .png, .webp) found inside this CBZ archive.');
  }

  const pages: BookPageData[] = [];
  for (let i = 0; i < imageEntries.length; i++) {
    const entry = imageEntries[i];
    const blob = await entry.async('blob');
    const url = URL.createObjectURL(new Blob([blob], { type: guessMimeType(entry.name) }));
    objectUrls.push(url);
    pages.push({
      pageNumber: i + 1,
      title: entry.name.split('/').pop(),
      blocks: [],
      canvasImageUrl: url,
      plainText: '',
    });
  }

  return { format: 'cbz', title: fallbackTitle, pages, objectUrls };
}

function parseFb2(text: string, fallbackTitle: string): ParsedBook {
  const domParser = new DOMParser();
  const doc = domParser.parseFromString(text, 'application/xml');
  const title =
    doc.querySelector('book-title')?.textContent?.trim() || fallbackTitle;

  const bodies = Array.from(doc.querySelectorAll('body'));
  const blocks: BookBlock[] = [];

  const walkSection = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const tag = child.localName.toLowerCase();
      if (tag === 'title') {
        const txt = (child.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ type: 'heading', level: 2, text: txt });
      } else if (tag === 'subtitle') {
        const txt = (child.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ type: 'heading', level: 3, text: txt });
      } else if (tag === 'p') {
        const txt = (child.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ type: 'paragraph', text: txt });
      } else if (tag === 'epigraph' || tag === 'cite') {
        const txt = (child.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) blocks.push({ type: 'quote', text: txt });
      } else if (tag === 'empty-line') {
        blocks.push({ type: 'divider' });
      } else if (tag === 'section' || tag === 'poem' || tag === 'stanza') {
        walkSection(child);
      }
    }
  };

  for (const body of bodies) {
    walkSection(body);
  }

  const pages: BookPageData[] = [];
  let pageBlocks: BookBlock[] = [];
  let chars = 0;
  for (const b of blocks) {
    const len = 'text' in b ? b.text.length : 30;
    if (pageBlocks.length > 0 && chars + len > 2000) {
      pages.push({
        pageNumber: pages.length + 1,
        blocks: pageBlocks,
        plainText: pageBlocks.map((pb) => ('text' in pb ? pb.text : '')).join(' '),
      });
      pageBlocks = [];
      chars = 0;
    }
    pageBlocks.push(b);
    chars += len;
  }
  if (pageBlocks.length > 0 || pages.length === 0) {
    pages.push({
      pageNumber: pages.length + 1,
      blocks:
        pageBlocks.length > 0
          ? pageBlocks
          : [{ type: 'paragraph', text: 'No readable content found in this FictionBook file.' }],
      plainText: pageBlocks.map((pb) => ('text' in pb ? pb.text : '')).join(' '),
    });
  }

  return { format: 'fb2', title, pages, objectUrls: [] };
}

export async function parseBookBytes(
  format: Exclude<BookFormat, 'pdf'>,
  bytes: ArrayBuffer,
  fallbackTitle: string
): Promise<ParsedBook> {
  if (format === 'epub') return parseEpub(bytes, fallbackTitle);
  if (format === 'cbz') return parseCbz(bytes, fallbackTitle);
  const decoder = new TextDecoder('utf-8');
  const text = decoder.decode(bytes);
  if (format === 'fb2') return parseFb2(text, fallbackTitle);
  return chunkTextIntoPages(text, format, fallbackTitle);
}

export function revokeParsedBook(book: ParsedBook | null): void {
  if (!book) return;
  for (const url of book.objectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
}
