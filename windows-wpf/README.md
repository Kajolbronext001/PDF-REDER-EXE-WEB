# FolioReader — Windows 11 x64 PDF & Ebook Study Reader

Lightweight, fast, strictly read-only Windows 11 desktop PDF reader built with **C# .NET 8** and **WPF**.

## Key Features
- **Supported Formats (Read-Only)**: PDF, EPUB, CBZ (scanned/comic image archives), FB2, TXT, and Markdown.
- **Home Dashboard**: Recently opened PDFs and books, Continue Reading progress cards, Reading History, Favourites, Bookmark Library, Quick Open, and multi-folder scanning.
- **7 Full-Page PDF Color Modes** (pixel-level BGRA processing on text, images, scans, charts & diagrams — never alters the original PDF):
  1. Original
  2. Dark Mode
  3. Full PDF Color Inversion
  4. Sepia
  5. Grayscale
  6. Eye Comfort (adjustable warm color temperature)
  7. Custom Reading Mode (background/text tint, brightness, contrast, saturation, invert-first option)
- **Reading Experience**: Single/Two-page layout, Zoom In/Out, Fit Width, Fit Page, Fullscreen (`F11`), Auto-scroll (Forward, Reverse, Stop, Speed slider), `Ctrl+D` Original/Dark toggle, automatic last-page resume.
- **Study Tools**: In-PDF search (`Ctrl+F`), visual page search navigation, copy page text, bookmarks (`Ctrl+B`), persistent local JSON storage (`%LOCALAPPDATA%\FolioReader\library-state.json`).
- **Strictly Read-Only**: Zero PDF editing, annotation, signing, merging, or splitting.

## Zero-Setup Cloud Build (Produces `PDFReader_Setup.exe`)
No Visual Studio or local command-line tools are required on your PC:
1. Upload this project folder to a free GitHub repository (or push directly via GitHub sync).
2. Open the **Actions** tab in GitHub — `Build Windows 11 PDFReader_Setup.exe` runs automatically on Microsoft's free `windows-latest` runner.
3. Click the finished workflow run and download **`PDFReader_Setup-win-x64`**, which contains **`PDFReader_Setup.exe`**.
4. Run `PDFReader_Setup.exe` on Windows 11 x64. All .NET 8 and PDFium dependencies are bundled for full offline use.
