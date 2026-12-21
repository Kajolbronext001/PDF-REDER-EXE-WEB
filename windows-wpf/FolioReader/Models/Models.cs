namespace FolioReader.Models;

public enum PdfColorMode
{
    Original,
    Dark,
    FullInversion,
    Sepia,
    Grayscale,
    EyeComfort,
    Custom
}

public enum PageViewLayout
{
    SinglePage,
    TwoPage
}

public enum ZoomFitMode
{
    Custom,
    FitWidth,
    FitPage
}

public sealed class AppearanceSettings
{
    public PdfColorMode Mode { get; set; } = PdfColorMode.Original;
    /// <summary>0.0 to 1.0 filter intensity multiplier.</summary>
    public double Intensity { get; set; } = 1.0;
    /// <summary>0.0 (neutral) to 1.0 (warm amber) for Eye Comfort mode.</summary>
    public double Warmth { get; set; } = 0.55;
    /// <summary>0.5 to 1.6 brightness multiplier for Custom mode.</summary>
    public double Brightness { get; set; } = 1.0;
    /// <summary>0.5 to 1.8 contrast multiplier for Custom mode.</summary>
    public double Contrast { get; set; } = 1.0;
    /// <summary>0.0 to 2.0 saturation multiplier for Custom mode.</summary>
    public double Saturation { get; set; } = 1.0;
    /// <summary>Hex background tint color for Custom mode (e.g. #1A1D24).</summary>
    public string CustomBackgroundHex { get; set; } = "#1A1D24";
    /// <summary>Hex text/foreground tint color for Custom mode (e.g. #E6E9EF).</summary>
    public string CustomForegroundHex { get; set; } = "#E6E9EF";
    public bool CustomInvertFirst { get; set; } = false;

    public AppearanceSettings Clone() => new()
    {
        Mode = Mode,
        Intensity = Intensity,
        Warmth = Warmth,
        Brightness = Brightness,
        Contrast = Contrast,
        Saturation = Saturation,
        CustomBackgroundHex = CustomBackgroundHex,
        CustomForegroundHex = CustomForegroundHex,
        CustomInvertFirst = CustomInvertFirst
    };
}

public sealed class ToolbarSettings
{
    public bool ShowZoomControls { get; set; } = true;
    public bool ShowAutoScroll { get; set; } = true;
    public bool ShowLayoutToggle { get; set; } = true;
    public bool ShowBookmarkButton { get; set; } = true;
    public bool ShowSearchButton { get; set; } = true;
    public bool ShowFullscreenButton { get; set; } = true;
}

public sealed class LibraryFolder
{
    public string Path { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public DateTime AddedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastScannedAt { get; set; }
    public int PdfCount { get; set; }
}

public sealed class PdfDocumentItem
{
    public string FilePath { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string FolderPath { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
    public int PageCount { get; set; }
    public int LastPage { get; set; } = 1;
    public DateTime? LastOpenedAt { get; set; }
    public bool IsFavorite { get; set; }
    public bool IsAvailable { get; set; } = true;
    public double TotalMinutesRead { get; set; }

    public double ProgressPercent => PageCount > 0 ? Math.Clamp((double)LastPage / PageCount * 100.0, 0, 100) : 0;
    public string ProgressLabel => PageCount > 0 ? $"{ProgressPercent:0}%" : "New";
    public string SizeLabel => FileSizeBytes >= 1024 * 1024
        ? $"{FileSizeBytes / (1024.0 * 1024.0):0.0} MB"
        : $"{Math.Max(1, FileSizeBytes / 1024.0):0} KB";
}

public sealed class BookmarkItem
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string FilePath { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public int PageNumber { get; set; }
    public string Label { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class ReadingHistoryItem
{
    public string FilePath { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public int LastPage { get; set; }
    public int PageCount { get; set; }
    public DateTime OpenedAt { get; set; } = DateTime.UtcNow;
}

public sealed class SearchHit
{
    public int PageNumber { get; set; }
    public string Snippet { get; set; } = string.Empty;
    public List<NormalizedRect> Rects { get; set; } = new();
}

public readonly record struct NormalizedRect(double X, double Y, double Width, double Height);

public sealed class AppState
{
    public bool IsDarkAppTheme { get; set; } = false;
    public AppearanceSettings Appearance { get; set; } = new();
    public ToolbarSettings Toolbar { get; set; } = new();
    public List<LibraryFolder> Folders { get; set; } = new();
    public List<PdfDocumentItem> Documents { get; set; } = new();
    public List<BookmarkItem> Bookmarks { get; set; } = new();
    public List<ReadingHistoryItem> History { get; set; } = new();
    public double AutoScrollSpeed { get; set; } = 36.0;
}
