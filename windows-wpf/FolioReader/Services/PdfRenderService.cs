using System.IO;
using System.Windows.Media.Imaging;
using Docnet.Core;
using Docnet.Core.Models;
using Docnet.Core.Readers;
using FolioReader.Models;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace FolioReader.Services;

/// <summary>
/// Read-only PDF rendering and text extraction service.
/// Uses Docnet.Core (PDFium) for fast BGRA pixel rendering and PdfPig for search & copy text.
/// Never writes to or modifies any PDF file.
/// </summary>
public sealed class PdfRenderService : IDisposable
{
    private readonly object _renderLock = new();
    private IDocReader? _docReader;
    private string? _currentPath;
    private int _pageCount;

    // Small bounded LRU cache of unfiltered BGRA pages for instant filter switching and low RAM.
    private readonly Dictionary<string, (byte[] Bytes, int Width, int Height)> _rawPageCache = new();
    private readonly LinkedList<string> _cacheOrder = new();
    private const int MaxCachedPages = 6;

    public int PageCount => _pageCount;
    public string? CurrentFilePath => _currentPath;

    public (bool Success, string? ErrorMessage, int PageCount) OpenDocument(string filePath)
    {
        CloseDocument();

        if (!File.Exists(filePath))
            return (false, "File not found on disk.", 0);

        try
        {
            lock (_renderLock)
            {
                // Dimension ceiling guarantees crisp rendering without excessive RAM usage.
                _docReader = DocLib.Instance.GetDocReader(filePath, new PageDimensions(1440, 2040));
                _pageCount = _docReader.GetPageCount();
                _currentPath = filePath;
            }
            return (true, null, _pageCount);
        }
        catch (Exception ex)
        {
            CloseDocument();
            return (false, $"Unable to open PDF (file may be corrupted, encrypted, or unsupported): {ex.Message}", 0);
        }
    }

    public int ProbePageCount(string filePath)
    {
        try
        {
            using var reader = DocLib.Instance.GetDocReader(filePath, new PageDimensions(320, 480));
            return reader.GetPageCount();
        }
        catch
        {
            return 0;
        }
    }

    public WriteableBitmap? RenderPage(int pageNumber, double zoomFactor, AppearanceSettings appearance)
    {
        int zeroBased = pageNumber - 1;
        if (_currentPath is null || zeroBased < 0 || zeroBased >= _pageCount)
            return null;

        int targetW = Math.Clamp((int)Math.Round(1080 * zoomFactor), 540, 2600);
        int targetH = Math.Clamp((int)Math.Round(1528 * zoomFactor), 760, 3600);
        string cacheKey = $"{pageNumber}:{targetW}x{targetH}";

        (byte[] Bytes, int Width, int Height) raw;
        lock (_renderLock)
        {
            if (_rawPageCache.TryGetValue(cacheKey, out raw))
            {
                _cacheOrder.Remove(cacheKey);
                _cacheOrder.AddFirst(cacheKey);
            }
            else
            {
                using var doc = DocLib.Instance.GetDocReader(_currentPath, new PageDimensions(targetW, targetH));
                using IPageReader pageReader = doc.GetPageReader(zeroBased);
                byte[] bytes = pageReader.GetImage();
                int w = pageReader.GetPageWidth();
                int h = pageReader.GetPageHeight();
                raw = (bytes, w, h);

                _rawPageCache[cacheKey] = raw;
                _cacheOrder.AddFirst(cacheKey);
                while (_cacheOrder.Count > MaxCachedPages)
                {
                    string oldest = _cacheOrder.Last!.Value;
                    _cacheOrder.RemoveLast();
                    _rawPageCache.Remove(oldest);
                }
            }
        }

        return ColorFilterProcessor.CreateFilteredBitmap(raw.Bytes, raw.Width, raw.Height, appearance);
    }

    public string ExtractPageText(int pageNumber)
    {
        if (_currentPath is null || !File.Exists(_currentPath))
            return string.Empty;

        try
        {
            using var pdf = PdfDocument.Open(_currentPath);
            if (pageNumber < 1 || pageNumber > pdf.NumberOfPages)
                return string.Empty;
            Page page = pdf.GetPage(pageNumber);
            return page.Text ?? string.Empty;
        }
        catch
        {
            return string.Empty;
        }
    }

    public List<SearchHit> SearchDocument(string query, CancellationToken cancellationToken = default)
    {
        var hits = new List<SearchHit>();
        if (_currentPath is null || string.IsNullOrWhiteSpace(query) || !File.Exists(_currentPath))
            return hits;

        string needle = query.Trim();

        try
        {
            using var pdf = PdfDocument.Open(_currentPath);
            foreach (Page page in pdf.GetPages())
            {
                cancellationToken.ThrowIfCancellationRequested();
                var words = page.GetWords().ToList();
                if (words.Count == 0)
                    continue;

                string fullText = string.Join(" ", words.Select(w => w.Text));
                if (!fullText.Contains(needle, StringComparison.OrdinalIgnoreCase))
                    continue;

                var queryTokens = needle.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                var matchedRects = new List<NormalizedRect>();

                for (int i = 0; i <= words.Count - queryTokens.Length; i++)
                {
                    bool allMatch = true;
                    for (int t = 0; t < queryTokens.Length; t++)
                    {
                        if (!words[i + t].Text.Contains(queryTokens[t], StringComparison.OrdinalIgnoreCase))
                        {
                            allMatch = false;
                            break;
                        }
                    }

                    if (!allMatch)
                        continue;

                    double minX = double.MaxValue;
                    double minY = double.MaxValue;
                    double maxX = double.MinValue;
                    double maxY = double.MinValue;

                    for (int t = 0; t < queryTokens.Length; t++)
                    {
                        var bb = words[i + t].BoundingBox;
                        minX = Math.Min(minX, bb.Left);
                        minY = Math.Min(minY, bb.Bottom);
                        maxX = Math.Max(maxX, bb.Right);
                        maxY = Math.Max(maxY, bb.Top);
                    }

                    // Convert PDF bottom-left origin coordinates to top-left normalized [0..1]
                    double nx = Math.Clamp(minX / page.Width, 0, 1);
                    double ny = Math.Clamp(1.0 - maxY / page.Height, 0, 1);
                    double nw = Math.Clamp((maxX - minX) / page.Width, 0, 1);
                    double nh = Math.Clamp((maxY - minY) / page.Height, 0, 1);
                    matchedRects.Add(new NormalizedRect(nx, ny, nw, nh));
                }

                int idx = fullText.IndexOf(needle, StringComparison.OrdinalIgnoreCase);
                int start = Math.Max(0, idx - 42);
                int len = Math.Min(fullText.Length - start, needle.Length + 84);
                string snippet = (start > 0 ? "..." : "") + fullText.Substring(start, len).Trim() + (start + len < fullText.Length ? "..." : "");

                hits.Add(new SearchHit
                {
                    PageNumber = page.Number,
                    Snippet = snippet,
                    Rects = matchedRects
                });
            }
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch
        {
            // Gracefully return partial results on malformed text streams.
        }

        return hits;
    }

    public void CloseDocument()
    {
        lock (_renderLock)
        {
            _rawPageCache.Clear();
            _cacheOrder.Clear();
            _docReader?.Dispose();
            _docReader = null;
            _currentPath = null;
            _pageCount = 0;
        }
    }

    public void Dispose() => CloseDocument();
}
