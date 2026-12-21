using System.IO;
using FolioReader.Models;

namespace FolioReader.Services;

public sealed class LibraryScannerService
{
    public IReadOnlyList<PdfDocumentItem> ScanFolders(
        IEnumerable<LibraryFolder> folders,
        IEnumerable<PdfDocumentItem> existingDocuments)
    {
        var existingByPath = existingDocuments
            .GroupBy(d => d.FilePath, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var discoveredPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<PdfDocumentItem>();

        foreach (var folder in folders)
        {
            int count = 0;
            if (Directory.Exists(folder.Path))
            {
                IEnumerable<string> files;
                try
                {
                    files = Directory.EnumerateFiles(folder.Path, "*.*", new EnumerationOptions
                    {
                        RecurseSubdirectories = true,
                        IgnoreInaccessible = true,
                        MatchCasing = MatchCasing.CaseInsensitive
                    }).Where(BookTextService.IsSupportedBookFile);
                }
                catch
                {
                    files = Array.Empty<string>();
                }

                foreach (string file in files)
                {
                    if (!discoveredPaths.Add(file))
                        continue;

                    count++;
                    var info = new FileInfo(file);
                    if (existingByPath.TryGetValue(file, out var existing))
                    {
                        existing.FileSizeBytes = info.Exists ? info.Length : existing.FileSizeBytes;
                        existing.IsAvailable = true;
                        existing.FolderPath = folder.Path;
                        result.Add(existing);
                    }
                    else
                    {
                        result.Add(new PdfDocumentItem
                        {
                            FilePath = file,
                            FileName = Path.GetFileNameWithoutExtension(file),
                            FolderPath = folder.Path,
                            FileSizeBytes = info.Exists ? info.Length : 0,
                            IsAvailable = true
                        });
                    }
                }
            }

            folder.PdfCount = count;
            folder.LastScannedAt = DateTime.UtcNow;
        }

        // Keep individually opened or favorited PDFs even if outside scanned folders.
        foreach (var existing in existingByPath.Values)
        {
            if (discoveredPaths.Contains(existing.FilePath))
                continue;

            bool exists = File.Exists(existing.FilePath);
            if (exists && (existing.LastOpenedAt.HasValue || existing.IsFavorite))
            {
                existing.IsAvailable = true;
                result.Add(existing);
            }
        }

        return result;
    }
}
