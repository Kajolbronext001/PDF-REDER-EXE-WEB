using System.IO;
using System.IO.Compression;
using System.Net;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace FolioReader.Services;

/// <summary>
/// Zero-dependency .NET 8 read-only ebook parser for EPUB, FB2, TXT, Markdown, and CBZ archives.
/// Uses built-in System.IO.Compression and System.Xml.Linq so no extra NuGet packages are needed.
/// </summary>
public static class BookTextService
{
    private static readonly string[] SupportedExtensions = { ".pdf", ".epub", ".cbz", ".fb2", ".txt", ".md", ".markdown" };

    public static bool IsSupportedBookFile(string filePath)
    {
        string ext = Path.GetExtension(filePath).ToLowerInvariant();
        return SupportedExtensions.Contains(ext);
    }

    public static List<string> LoadBookPages(string filePath)
    {
        string ext = Path.GetExtension(filePath).ToLowerInvariant();
        return ext switch
        {
            ".epub" => LoadEpubPages(filePath),
            ".fb2" => LoadFb2Pages(filePath),
            ".txt" or ".md" or ".markdown" => PaginateText(File.ReadAllText(filePath)),
            _ => new List<string>()
        };
    }

    public static List<byte[]> LoadCbzImagePages(string filePath)
    {
        var images = new List<byte[]>();
        using var archive = ZipFile.OpenRead(filePath);
        var entries = archive.Entries
            .Where(e => Regex.IsMatch(e.FullName, @"\.(jpe?g|png|webp|bmp)$", RegexOptions.IgnoreCase) &&
                        !e.FullName.Contains("__MACOSX", StringComparison.OrdinalIgnoreCase))
            .OrderBy(e => e.FullName, StringComparer.OrdinalIgnoreCase);

        foreach (var entry in entries)
        {
            using var stream = entry.Open();
            using var ms = new MemoryStream();
            stream.CopyTo(ms);
            images.Add(ms.ToArray());
        }
        return images;
    }

    private static List<string> LoadEpubPages(string filePath)
    {
        var textChunks = new List<string>();
        using var archive = ZipFile.OpenRead(filePath);
        var htmlEntries = archive.Entries
            .Where(e => Regex.IsMatch(e.FullName, @"\.(x?html?|htm)$", RegexOptions.IgnoreCase) &&
                        !e.FullName.Contains("nav", StringComparison.OrdinalIgnoreCase))
            .OrderBy(e => e.FullName, StringComparer.OrdinalIgnoreCase);

        foreach (var entry in htmlEntries)
        {
            using var reader = new StreamReader(entry.Open());
            string raw = reader.ReadToEnd();
            string cleaned = StripHtml(raw);
            if (!string.IsNullOrWhiteSpace(cleaned))
                textChunks.Add(cleaned);
        }

        return PaginateText(string.Join("\n\n", textChunks));
    }

    private static List<string> LoadFb2Pages(string filePath)
    {
        var doc = XDocument.Load(filePath);
        var paragraphs = doc.Descendants()
            .Where(el => el.Name.LocalName is "p" or "title" or "subtitle" or "v")
            .Select(el => Regex.Replace(el.Value, @"\s+", " ").Trim())
            .Where(s => s.Length > 0);
        return PaginateText(string.Join("\n\n", paragraphs));
    }

    private static string StripHtml(string html)
    {
        string noScripts = Regex.Replace(html, @"<(script|style)[^>]*>[\s\S]*?</\1>", " ", RegexOptions.IgnoreCase);
        string withBreaks = Regex.Replace(noScripts, @"</?(p|div|br|h[1-6]|li|tr|blockquote)[^>]*>", "\n\n", RegexOptions.IgnoreCase);
        string stripped = Regex.Replace(withBreaks, "<[^>]+>", " ");
        string decoded = WebUtility.HtmlDecode(stripped);
        return Regex.Replace(decoded, @"\n{3,}", "\n\n").Trim();
    }

    private static List<string> PaginateText(string fullText, int charsPerPage = 1900)
    {
        var pages = new List<string>();
        var blocks = Regex.Split(fullText.Replace("\r\n", "\n"), @"\n{2,}")
            .Select(b => b.Trim())
            .Where(b => b.Length > 0);

        var current = new List<string>();
        int length = 0;

        foreach (string block in blocks)
        {
            if (current.Count > 0 && length + block.Length > charsPerPage)
            {
                pages.Add(string.Join("\n\n", current));
                current.Clear();
                length = 0;
            }
            current.Add(block);
            length += block.Length;
        }

        if (current.Count > 0)
            pages.Add(string.Join("\n\n", current));

        if (pages.Count == 0)
            pages.Add("This file does not contain readable text.");

        return pages;
    }
}
