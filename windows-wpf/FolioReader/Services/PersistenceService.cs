using System.IO;
using System.Text.Json;
using FolioReader.Models;

namespace FolioReader.Services;

public sealed class PersistenceService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true
    };

    private readonly string _storageFilePath;

    public PersistenceService()
    {
        string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string dir = Path.Combine(appData, "FolioReader");
        Directory.CreateDirectory(dir);
        _storageFilePath = Path.Combine(dir, "library-state.json");
    }

    public AppState Load()
    {
        try
        {
            if (!File.Exists(_storageFilePath))
                return new AppState();

            string json = File.ReadAllText(_storageFilePath);
            return JsonSerializer.Deserialize<AppState>(json, JsonOptions) ?? new AppState();
        }
        catch
        {
            return new AppState();
        }
    }

    public void Save(AppState state)
    {
        try
        {
            string tmpPath = _storageFilePath + ".tmp";
            string json = JsonSerializer.Serialize(state, JsonOptions);
            File.WriteAllText(tmpPath, json);
            File.Move(tmpPath, _storageFilePath, overwrite: true);
        }
        catch
        {
            // Swallow transient IO errors silently to avoid interrupting reading.
        }
    }
}
