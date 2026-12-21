using System.Collections.ObjectModel;
using System.Globalization;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using FolioReader.Infrastructure;
using FolioReader.Models;
using FolioReader.Services;
using Microsoft.Win32;

namespace FolioReader.ViewModels;

public sealed class MainViewModel : ObservableObject, IDisposable
{
    private readonly PersistenceService _persistence = new();
    private readonly LibraryScannerService _scanner = new();
    private readonly PdfRenderService _renderer = new();
    private readonly AppState _state;

    private CancellationTokenSource? _searchCts;
    private PdfDocumentItem? _activeDocument;
    private WriteableBitmap? _primaryPageImage;
    private WriteableBitmap? _secondaryPageImage;
    private int _currentPage = 1;
    private int _totalPages;
    private double _zoomFactor = 1.0;
    private bool _isReadingView;
    private bool _isAppearanceOpen = false;
    private bool _isSearchOpen;
    private bool _isToolbarConfigOpen;
    private bool _isFullscreen;
    private string _librarySearchQuery = string.Empty;
    private string _pdfSearchQuery = string.Empty;
    private int _activeSearchHitIndex = -1;
    private string _errorMessage = string.Empty;
    private string _statusMessage = string.Empty;
    private PageViewLayout _layoutMode = PageViewLayout.SinglePage;
    private ZoomFitMode _zoomFitMode = ZoomFitMode.FitWidth;
    private string _dashboardSection = "Recent";
    private PdfColorMode _lastNonOriginalDarkMode = PdfColorMode.Dark;
    private List<string>? _bookTextPages;
    private List<byte[]>? _cbzImagePages;

    public MainViewModel()
    {
        _state = _persistence.Load();

        Folders = new ObservableCollection<LibraryFolder>(_state.Folders);
        AllDocuments = new ObservableCollection<PdfDocumentItem>(_state.Documents);
        FilteredDocuments = new ObservableCollection<PdfDocumentItem>();
        Bookmarks = new ObservableCollection<BookmarkItem>(_state.Bookmarks.OrderByDescending(b => b.CreatedAt));
        History = new ObservableCollection<ReadingHistoryItem>(_state.History.OrderByDescending(h => h.OpenedAt));
        SearchHits = new ObservableCollection<SearchHit>();

        if (Application.Current is App app)
            app.ApplyTheme(_state.IsDarkAppTheme);

        OpenPdfCommand = new RelayCommand(OpenPdfDialog);
        AddFolderCommand = new RelayCommand(AddFolderDialog);
        RefreshFoldersCommand = new RelayCommand(RefreshFolders);
        GoHomeCommand = new RelayCommand(GoHome);
        ToggleThemeCommand = new RelayCommand(ToggleTheme);
        ToggleOriginalDarkCommand = new RelayCommand(ToggleOriginalDark);
        ToggleFavoriteCommand = new RelayCommand(p => { if (p is PdfDocumentItem doc) ToggleFavorite(doc); });
        OpenDocumentCommand = new RelayCommand(p => { if (p is PdfDocumentItem doc) OpenDocument(doc.FilePath); });
        RemoveFolderCommand = new RelayCommand(p => { if (p is LibraryFolder folder) RemoveFolder(folder); });
        ToggleBookmarkCommand = new RelayCommand(ToggleCurrentPageBookmark);
        OpenBookmarkCommand = new RelayCommand(p => { if (p is BookmarkItem bm) OpenDocument(bm.FilePath, bm.PageNumber); });
        PrevPageCommand = new RelayCommand(() => NavigateToPage(_currentPage - PageStep), () => _currentPage > 1);
        NextPageCommand = new RelayCommand(() => NavigateToPage(_currentPage + PageStep), () => _currentPage + PageStep <= _totalPages || _currentPage < _totalPages);
        ZoomInCommand = new RelayCommand(() => SetZoom(_zoomFactor + 0.15));
        ZoomOutCommand = new RelayCommand(() => SetZoom(_zoomFactor - 0.15));
        FitWidthCommand = new RelayCommand(() => { ZoomFitMode = ZoomFitMode.FitWidth; SetZoom(1.1); });
        FitPageCommand = new RelayCommand(() => { ZoomFitMode = ZoomFitMode.FitPage; SetZoom(0.9); });
        ToggleLayoutCommand = new RelayCommand(ToggleLayout);
        ToggleAppearancePanelCommand = new RelayCommand(() => IsAppearanceOpen = !IsAppearanceOpen);
        ToggleSearchPanelCommand = new RelayCommand(() => IsSearchOpen = !IsSearchOpen);
        ToggleToolbarConfigCommand = new RelayCommand(() => IsToolbarConfigOpen = !IsToolbarConfigOpen);
        ToggleFullscreenCommand = new RelayCommand(() => IsFullscreen = !IsFullscreen);
        RunSearchCommand = new RelayCommand(async () => await ExecuteSearchAsync());
        NextSearchHitCommand = new RelayCommand(() => MoveSearchHit(1), () => SearchHits.Count > 0);
        PrevSearchHitCommand = new RelayCommand(() => MoveSearchHit(-1), () => SearchHits.Count > 0);
        CopyPageTextCommand = new RelayCommand(CopyCurrentPageText);
        SetColorModeCommand = new RelayCommand(p => { if (p is PdfColorMode m) SetColorMode(m); });
        SetDashboardSectionCommand = new RelayCommand(p => { if (p is string s) { DashboardSection = s; RefreshFilteredDocuments(); } });

        RefreshFilteredDocuments();
    }

    public ObservableCollection<LibraryFolder> Folders { get; }
    public ObservableCollection<PdfDocumentItem> AllDocuments { get; }
    public ObservableCollection<PdfDocumentItem> FilteredDocuments { get; }
    public ObservableCollection<BookmarkItem> Bookmarks { get; }
    public ObservableCollection<ReadingHistoryItem> History { get; }
    public ObservableCollection<SearchHit> SearchHits { get; }

    public AppearanceSettings Appearance => _state.Appearance;
    public ToolbarSettings Toolbar => _state.Toolbar;

    public bool IsDarkAppTheme
    {
        get => _state.IsDarkAppTheme;
        set
        {
            if (_state.IsDarkAppTheme == value) return;
            _state.IsDarkAppTheme = value;
            if (Application.Current is App app)
                app.ApplyTheme(value);
            OnPropertyChanged();
            SaveState();
        }
    }

    public double AutoScrollSpeed
    {
        get => _state.AutoScrollSpeed;
        set { _state.AutoScrollSpeed = Math.Clamp(value, 8, 180); OnPropertyChanged(); SaveState(); }
    }

    public bool IsReadingView { get => _isReadingView; set => SetProperty(ref _isReadingView, value); }
    public bool IsAppearanceOpen { get => _isAppearanceOpen; set => SetProperty(ref _isAppearanceOpen, value); }
    public bool IsSearchOpen { get => _isSearchOpen; set => SetProperty(ref _isSearchOpen, value); }
    public bool IsToolbarConfigOpen { get => _isToolbarConfigOpen; set => SetProperty(ref _isToolbarConfigOpen, value); }
    public bool IsFullscreen { get => _isFullscreen; set => SetProperty(ref _isFullscreen, value); }
    public string DashboardSection { get => _dashboardSection; set => SetProperty(ref _dashboardSection, value); }

    public PdfDocumentItem? ActiveDocument { get => _activeDocument; private set => SetProperty(ref _activeDocument, value); }
    public WriteableBitmap? PrimaryPageImage { get => _primaryPageImage; private set => SetProperty(ref _primaryPageImage, value); }
    public WriteableBitmap? SecondaryPageImage { get => _secondaryPageImage; private set => SetProperty(ref _secondaryPageImage, value); }

    public int CurrentPage { get => _currentPage; set { if (SetProperty(ref _currentPage, value)) OnPropertyChanged(nameof(ProgressPercent)); } }
    public int TotalPages { get => _totalPages; private set { if (SetProperty(ref _totalPages, value)) OnPropertyChanged(nameof(ProgressPercent)); } }
    public double ProgressPercent => _totalPages > 0 ? Math.Clamp((double)_currentPage / _totalPages * 100.0, 0, 100) : 0;
    public double ZoomFactor { get => _zoomFactor; private set { if (SetProperty(ref _zoomFactor, value)) OnPropertyChanged(nameof(ZoomLabel)); } }
    public string ZoomLabel => $"{_zoomFactor * 100:0}%";
    public PageViewLayout LayoutMode { get => _layoutMode; set { if (SetProperty(ref _layoutMode, value)) { OnPropertyChanged(nameof(IsTwoPage)); RenderCurrentSpread(); } } }
    public bool IsTwoPage => _layoutMode == PageViewLayout.TwoPage;
    public ZoomFitMode ZoomFitMode { get => _zoomFitMode; set => SetProperty(ref _zoomFitMode, value); }
    public string LibrarySearchQuery { get => _librarySearchQuery; set { if (SetProperty(ref _librarySearchQuery, value)) RefreshFilteredDocuments(); } }
    public string PdfSearchQuery { get => _pdfSearchQuery; set => SetProperty(ref _pdfSearchQuery, value); }
    public int ActiveSearchHitIndex { get => _activeSearchHitIndex; set => SetProperty(ref _activeSearchHitIndex, value); }
    public string ErrorMessage { get => _errorMessage; set => SetProperty(ref _errorMessage, value); }
    public string StatusMessage { get => _statusMessage; set => SetProperty(ref _statusMessage, value); }
    public PdfColorMode SelectedColorMode { get => _state.Appearance.Mode; set => SetColorMode(value); }
    public double FilterIntensity { get => _state.Appearance.Intensity; set { _state.Appearance.Intensity = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public double EyeComfortWarmth { get => _state.Appearance.Warmth; set { _state.Appearance.Warmth = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public double CustomBrightness { get => _state.Appearance.Brightness; set { _state.Appearance.Brightness = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public double CustomContrast { get => _state.Appearance.Contrast; set { _state.Appearance.Contrast = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public double CustomSaturation { get => _state.Appearance.Saturation; set { _state.Appearance.Saturation = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public string CustomBackgroundHex { get => _state.Appearance.CustomBackgroundHex; set { _state.Appearance.CustomBackgroundHex = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public string CustomForegroundHex { get => _state.Appearance.CustomForegroundHex; set { _state.Appearance.CustomForegroundHex = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }
    public bool CustomInvertFirst { get => _state.Appearance.CustomInvertFirst; set { _state.Appearance.CustomInvertFirst = value; OnPropertyChanged(); RenderCurrentSpread(); SaveState(); } }

    public bool IsCurrentPageBookmarked => _activeDocument != null &&
        Bookmarks.Any(b => string.Equals(b.FilePath, _activeDocument.FilePath, StringComparison.OrdinalIgnoreCase) && b.PageNumber == _currentPage);

    public IEnumerable<PdfDocumentItem> ContinueReadingItems => AllDocuments
        .Where(d => d.LastOpenedAt.HasValue && d.PageCount > 0)
        .OrderByDescending(d => d.LastOpenedAt)
        .Take(4);

    private int PageStep => _layoutMode == PageViewLayout.TwoPage ? 2 : 1;

    public RelayCommand OpenPdfCommand { get; }
    public RelayCommand AddFolderCommand { get; }
    public RelayCommand RefreshFoldersCommand { get; }
    public RelayCommand GoHomeCommand { get; }
    public RelayCommand ToggleThemeCommand { get; }
    public RelayCommand ToggleOriginalDarkCommand { get; }
    public RelayCommand ToggleFavoriteCommand { get; }
    public RelayCommand OpenDocumentCommand { get; }
    public RelayCommand RemoveFolderCommand { get; }
    public RelayCommand ToggleBookmarkCommand { get; }
    public RelayCommand OpenBookmarkCommand { get; }
    public RelayCommand PrevPageCommand { get; }
    public RelayCommand NextPageCommand { get; }
    public RelayCommand ZoomInCommand { get; }
    public RelayCommand ZoomOutCommand { get; }
    public RelayCommand FitWidthCommand { get; }
    public RelayCommand FitPageCommand { get; }
    public RelayCommand ToggleLayoutCommand { get; }
    public RelayCommand ToggleAppearancePanelCommand { get; }
    public RelayCommand ToggleSearchPanelCommand { get; }
    public RelayCommand ToggleToolbarConfigCommand { get; }
    public RelayCommand ToggleFullscreenCommand { get; }
    public RelayCommand RunSearchCommand { get; }
    public RelayCommand NextSearchHitCommand { get; }
    public RelayCommand PrevSearchHitCommand { get; }
    public RelayCommand CopyPageTextCommand { get; }
    public RelayCommand SetColorModeCommand { get; }
    public RelayCommand SetDashboardSectionCommand { get; }

    public void OpenPdfDialog()
    {
        var dialog = new OpenFileDialog
        {
            Title = "Open PDF or Ebook",
            Filter = "Supported Books (*.pdf;*.epub;*.cbz;*.fb2;*.txt;*.md)|*.pdf;*.epub;*.cbz;*.fb2;*.txt;*.md;*.markdown|PDF Files (*.pdf)|*.pdf|EPUB Books (*.epub)|*.epub|Comic & Scanned Books (*.cbz)|*.cbz|All Files (*.*)|*.*",
            Multiselect = false
        };
        if (dialog.ShowDialog() == true)
            OpenDocument(dialog.FileName);
    }

    public void AddFolderDialog()
    {
        var dialog = new OpenFolderDialog
        {
            Title = "Select a folder containing PDFs"
        };
        if (dialog.ShowDialog() == true && !string.IsNullOrWhiteSpace(dialog.FolderName))
        {
            if (Folders.Any(f => string.Equals(f.Path, dialog.FolderName, StringComparison.OrdinalIgnoreCase)))
                return;

            var folder = new LibraryFolder
            {
                Path = dialog.FolderName,
                DisplayName = Path.GetFileName(dialog.FolderName.TrimEnd(Path.DirectorySeparatorChar)) is { Length: > 0 } name
                    ? name
                    : dialog.FolderName
            };
            Folders.Add(folder);
            _state.Folders.Add(folder);
            RefreshFolders();
        }
    }

    public void RemoveFolder(LibraryFolder folder)
    {
        Folders.Remove(folder);
        _state.Folders.Remove(folder);
        RefreshFolders();
    }

    public void RefreshFolders()
    {
        var scanned = _scanner.ScanFolders(_state.Folders, _state.Documents);
        _state.Documents.Clear();
        _state.Documents.AddRange(scanned);
        AllDocuments.Clear();
        foreach (var d in scanned)
            AllDocuments.Add(d);

        // Refresh folder counts in UI
        var copy = Folders.ToList();
        Folders.Clear();
        foreach (var f in copy) Folders.Add(f);

        RefreshFilteredDocuments();
        OnPropertyChanged(nameof(ContinueReadingItems));
        SaveState();
        StatusMessage = $"Library refreshed: {AllDocuments.Count} PDF files indexed.";
    }

    public void OpenDocument(string filePath, int? requestedPage = null)
    {
        ErrorMessage = string.Empty;
        _bookTextPages = null;
        _cbzImagePages = null;
        _renderer.CloseDocument();

        string ext = Path.GetExtension(filePath).ToLowerInvariant();
        int pageCount;

        try
        {
            if (ext == ".pdf")
            {
                var (success, error, pdfPages) = _renderer.OpenDocument(filePath);
                if (!success)
                {
                    ErrorMessage = error ?? "Unable to open PDF.";
                    return;
                }
                pageCount = pdfPages;
            }
            else if (ext == ".cbz")
            {
                _cbzImagePages = BookTextService.LoadCbzImagePages(filePath);
                if (_cbzImagePages.Count == 0)
                {
                    ErrorMessage = "No page images found inside this CBZ archive.";
                    return;
                }
                pageCount = _cbzImagePages.Count;
            }
            else if (BookTextService.IsSupportedBookFile(filePath))
            {
                _bookTextPages = BookTextService.LoadBookPages(filePath);
                pageCount = Math.Max(1, _bookTextPages.Count);
            }
            else
            {
                ErrorMessage = $"Unsupported file format: {ext}";
                return;
            }
        }
        catch (Exception ex)
        {
            ErrorMessage = $"Unable to open file: {ex.Message}";
            return;
        }

        var existing = AllDocuments.FirstOrDefault(d => string.Equals(d.FilePath, filePath, StringComparison.OrdinalIgnoreCase));
        if (existing is null)
        {
            var info = new FileInfo(filePath);
            existing = new PdfDocumentItem
            {
                FilePath = filePath,
                FileName = Path.GetFileNameWithoutExtension(filePath),
                FolderPath = Path.GetDirectoryName(filePath) ?? string.Empty,
                FileSizeBytes = info.Exists ? info.Length : 0
            };
            AllDocuments.Add(existing);
            _state.Documents.Add(existing);
        }

        existing.PageCount = pageCount;
        existing.LastOpenedAt = DateTime.UtcNow;
        int startPage = Math.Clamp(requestedPage ?? (existing.LastPage > 0 ? existing.LastPage : 1), 1, Math.Max(1, pageCount));
        existing.LastPage = startPage;

        ActiveDocument = existing;
        TotalPages = pageCount;
        CurrentPage = startPage;
        SearchHits.Clear();
        ActiveSearchHitIndex = -1;
        IsReadingView = true;

        var historyEntry = new ReadingHistoryItem
        {
            FilePath = existing.FilePath,
            FileName = existing.FileName,
            LastPage = startPage,
            PageCount = pageCount,
            OpenedAt = DateTime.UtcNow
        };
        _state.History.RemoveAll(h => string.Equals(h.FilePath, existing.FilePath, StringComparison.OrdinalIgnoreCase));
        _state.History.Insert(0, historyEntry);
        if (_state.History.Count > 100) _state.History.RemoveAt(_state.History.Count - 1);

        History.Clear();
        foreach (var h in _state.History) History.Add(h);

        RenderCurrentSpread();
        OnPropertyChanged(nameof(IsCurrentPageBookmarked));
        OnPropertyChanged(nameof(ContinueReadingItems));
        RefreshFilteredDocuments();
        SaveState();
    }

    public void NavigateToPage(int pageNumber)
    {
        if (_activeDocument is null || _totalPages <= 0)
            return;

        int clamped = Math.Clamp(pageNumber, 1, _totalPages);
        CurrentPage = clamped;
        _activeDocument.LastPage = clamped;
        _activeDocument.LastOpenedAt = DateTime.UtcNow;

        var hist = _state.History.FirstOrDefault(h => string.Equals(h.FilePath, _activeDocument.FilePath, StringComparison.OrdinalIgnoreCase));
        if (hist != null)
        {
            hist.LastPage = clamped;
            hist.OpenedAt = DateTime.UtcNow;
        }

        RenderCurrentSpread();
        OnPropertyChanged(nameof(IsCurrentPageBookmarked));
        SaveState();
    }

    public void SetZoom(double newZoom)
    {
        ZoomFactor = Math.Clamp(newZoom, 0.5, 2.5);
        RenderCurrentSpread();
    }

    public void SetColorMode(PdfColorMode mode)
    {
        if (mode != PdfColorMode.Original)
            _lastNonOriginalDarkMode = mode == PdfColorMode.FullInversion ? PdfColorMode.FullInversion : PdfColorMode.Dark;

        _state.Appearance.Mode = mode;
        OnPropertyChanged(nameof(SelectedColorMode));
        RenderCurrentSpread();
        SaveState();
    }

    public void ToggleOriginalDark()
    {
        if (_state.Appearance.Mode == PdfColorMode.Original)
            SetColorMode(_lastNonOriginalDarkMode);
        else
            SetColorMode(PdfColorMode.Original);
    }

    public void ToggleLayout()
    {
        LayoutMode = _layoutMode == PageViewLayout.SinglePage
            ? PageViewLayout.TwoPage
            : PageViewLayout.SinglePage;
    }

    public void ToggleFavorite(PdfDocumentItem doc)
    {
        doc.IsFavorite = !doc.IsFavorite;
        RefreshFilteredDocuments();
        SaveState();
    }

    public void ToggleCurrentPageBookmark()
    {
        if (_activeDocument is null)
            return;

        var existing = Bookmarks.FirstOrDefault(b =>
            string.Equals(b.FilePath, _activeDocument.FilePath, StringComparison.OrdinalIgnoreCase) &&
            b.PageNumber == _currentPage);

        if (existing != null)
        {
            Bookmarks.Remove(existing);
            _state.Bookmarks.Remove(existing);
            StatusMessage = $"Removed bookmark on page {_currentPage}.";
        }
        else
        {
            var bm = new BookmarkItem
            {
                FilePath = _activeDocument.FilePath,
                FileName = _activeDocument.FileName,
                PageNumber = _currentPage,
                Label = $"{_activeDocument.FileName} — Page {_currentPage}"
            };
            Bookmarks.Insert(0, bm);
            _state.Bookmarks.Insert(0, bm);
            StatusMessage = $"Bookmarked page {_currentPage}.";
        }

        OnPropertyChanged(nameof(IsCurrentPageBookmarked));
        SaveState();
    }

    public void GoHome()
    {
        IsReadingView = false;
        IsFullscreen = false;
        OnPropertyChanged(nameof(ContinueReadingItems));
        RefreshFilteredDocuments();
        SaveState();
    }

    public void ToggleTheme() => IsDarkAppTheme = !IsDarkAppTheme;

    public async Task ExecuteSearchAsync()
    {
        _searchCts?.Cancel();
        _searchCts = new CancellationTokenSource();
        var token = _searchCts.Token;

        SearchHits.Clear();
        ActiveSearchHitIndex = -1;

        if (string.IsNullOrWhiteSpace(_pdfSearchQuery) || _activeDocument is null)
            return;

        StatusMessage = "Searching document...";
        try
        {
            List<SearchHit> hits;
            if (_bookTextPages != null)
            {
                hits = SearchBookTextPages(_bookTextPages, _pdfSearchQuery);
            }
            else if (_cbzImagePages != null)
            {
                hits = new List<SearchHit>();
            }
            else
            {
                hits = await Task.Run(() => _renderer.SearchDocument(_pdfSearchQuery, token), token);
            }
            if (token.IsCancellationRequested) return;

            foreach (var h in hits) SearchHits.Add(h);
            if (hits.Count > 0)
            {
                ActiveSearchHitIndex = 0;
                NavigateToPage(hits[0].PageNumber);
                StatusMessage = $"Found matches on {hits.Count} page(s).";
            }
            else
            {
                StatusMessage = "No matching text found.";
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    public void MoveSearchHit(int delta)
    {
        if (SearchHits.Count == 0) return;
        int next = (ActiveSearchHitIndex + delta + SearchHits.Count) % SearchHits.Count;
        ActiveSearchHitIndex = next;
        NavigateToPage(SearchHits[next].PageNumber);
    }

    public void CopyCurrentPageText()
    {
        string text = _bookTextPages != null && _currentPage >= 1 && _currentPage <= _bookTextPages.Count
            ? _bookTextPages[_currentPage - 1]
            : _renderer.ExtractPageText(_currentPage);
        if (!string.IsNullOrWhiteSpace(text))
        {
            Clipboard.SetText(text);
            StatusMessage = $"Copied text from page {_currentPage} to clipboard.";
        }
        else
        {
            StatusMessage = "This page has no selectable text layer (scanned image).";
        }
    }

    public void RenderCurrentSpread()
    {
        if (_activeDocument is null || _totalPages <= 0)
            return;

        PrimaryPageImage = RenderSinglePage(_currentPage);
        if (_layoutMode == PageViewLayout.TwoPage && _currentPage + 1 <= _totalPages)
            SecondaryPageImage = RenderSinglePage(_currentPage + 1);
        else
            SecondaryPageImage = null;
    }

    private WriteableBitmap? RenderSinglePage(int pageNumber)
    {
        if (_cbzImagePages != null)
        {
            if (pageNumber < 1 || pageNumber > _cbzImagePages.Count) return null;
            using var ms = new MemoryStream(_cbzImagePages[pageNumber - 1]);
            var img = new BitmapImage();
            img.BeginInit();
            img.CacheOption = BitmapCacheOption.OnLoad;
            img.StreamSource = ms;
            img.EndInit();
            img.Freeze();
            var bgra = new FormatConvertedBitmap(img, PixelFormats.Bgra32, null, 0);
            int stride = bgra.PixelWidth * 4;
            byte[] pixels = new byte[stride * bgra.PixelHeight];
            bgra.CopyPixels(pixels, stride, 0);
            return ColorFilterProcessor.CreateFilteredBitmap(pixels, bgra.PixelWidth, bgra.PixelHeight, _state.Appearance);
        }

        if (_bookTextPages != null)
        {
            if (pageNumber < 1 || pageNumber > _bookTextPages.Count) return null;
            int w = Math.Clamp((int)Math.Round(900 * _zoomFactor), 520, 2000);
            int h = Math.Clamp((int)Math.Round(1240 * _zoomFactor), 720, 2600);
            var visual = new DrawingVisual();
            using (var dc = visual.RenderOpen())
            {
                dc.DrawRectangle(Brushes.White, null, new Rect(0, 0, w, h));
                double pad = 64 * _zoomFactor;
                var formatted = new FormattedText(
                    _bookTextPages[pageNumber - 1],
                    CultureInfo.CurrentCulture,
                    FlowDirection.LeftToRight,
                    new Typeface("Segoe UI"),
                    18 * _zoomFactor,
                    new SolidColorBrush(Color.FromRgb(24, 28, 36)),
                    VisualTreeHelper.GetDpi(visual).PixelsPerDip)
                {
                    MaxTextWidth = Math.Max(200, w - pad * 2),
                    MaxTextHeight = Math.Max(200, h - pad * 2),
                    LineHeight = 28 * _zoomFactor
                };
                dc.DrawText(formatted, new Point(pad, pad));
            }
            var rtb = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32);
            rtb.Render(visual);
            int stride = w * 4;
            byte[] pixels = new byte[stride * h];
            rtb.CopyPixels(pixels, stride, 0);
            return ColorFilterProcessor.CreateFilteredBitmap(pixels, w, h, _state.Appearance);
        }

        return _renderer.RenderPage(pageNumber, _zoomFactor, _state.Appearance);
    }

    private static List<SearchHit> SearchBookTextPages(List<string> pages, string query)
    {
        var hits = new List<SearchHit>();
        string needle = query.Trim();
        for (int i = 0; i < pages.Count; i++)
        {
            int idx = pages[i].IndexOf(needle, StringComparison.OrdinalIgnoreCase);
            if (idx < 0) continue;
            int start = Math.Max(0, idx - 40);
            int len = Math.Min(pages[i].Length - start, needle.Length + 80);
            hits.Add(new SearchHit
            {
                PageNumber = i + 1,
                Snippet = pages[i].Substring(start, len).Replace('\n', ' ').Trim()
            });
        }
        return hits;
    }

    private void RefreshFilteredDocuments()
    {
        IEnumerable<PdfDocumentItem> items = AllDocuments;

        if (_dashboardSection == "Favorites")
            items = items.Where(d => d.IsFavorite);
        else if (_dashboardSection == "Recent")
            items = items.OrderByDescending(d => d.LastOpenedAt ?? DateTime.MinValue);

        if (!string.IsNullOrWhiteSpace(_librarySearchQuery))
        {
            string q = _librarySearchQuery.Trim();
            items = items.Where(d => d.FileName.Contains(q, StringComparison.OrdinalIgnoreCase));
        }

        FilteredDocuments.Clear();
        foreach (var d in items) FilteredDocuments.Add(d);
    }

    private void SaveState() => _persistence.Save(_state);

    public void Dispose()
    {
        _searchCts?.Cancel();
        _searchCts?.Dispose();
        _renderer.Dispose();
    }
}
