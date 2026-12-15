using System.Diagnostics.CodeAnalysis;
using System.Text.Json;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Services;

public class AppConfigService(IJSInProcessRuntime js) : IAppConfigService
{
    // Prefixed: all the sites hosted on the same github.io domain share the same storage.
    // Also used in index.html, to apply the theme before the app is loaded
    private const string StorageKey = "Blazor-Midi-GoKeys.config";
    private const string BackupKey = StorageKey + ".backup";

    public AppConfig Config { get; private set; } = new();

    public string? StorageError { get; private set; }

    public event Action? Changed;

    public void Load()
    {
        try
        {
            var json = js.Invoke<string?>("localStorage.getItem", StorageKey);
            if (string.IsNullOrEmpty(json)) return;

            if (TryParse(json, out var config, out var error))
            {
                Config = config;
                return;
            }

            // The next save overwrites the unreadable content: keep a copy
            StorageError = $"The saved configuration could not be read: {error}";
            js.InvokeVoid("localStorage.setItem", BackupKey, json);
        }
        catch (JSException ex)
        {
            StorageError ??= "The browser storage is not available.";
            Console.WriteLine($"{StorageError} {ex.Message}");
        }
    }

    public void Save()
    {
        try
        {
            js.InvokeVoid("localStorage.setItem", StorageKey, Export());
            StorageError = null;
        }
        catch (JSException ex)
        {
            StorageError = "Your changes could not be saved in this browser: download the configuration to keep them.";
            Console.WriteLine($"{StorageError} {ex.Message}");
        }

        Changed?.Invoke();
    }

    public string Export() => JsonSerializer.Serialize(Config, AppConfigJsonContext.Default.AppConfig);

    public bool TryParse(string json, [NotNullWhen(true)] out AppConfig? config, [NotNullWhen(false)] out string? error)
    {
        config = null;

        AppConfig? parsed;
        try
        {
            parsed = JsonSerializer.Deserialize(json, AppConfigJsonContext.Default.AppConfig);
        }
        catch (JsonException)
        {
            parsed = null;
        }

        error = parsed is null ? "this is not a valid configuration file." : Validate(parsed);
        if (error is not null) return false;

        config = parsed!;
        return true;
    }

    public void Replace(AppConfig config)
    {
        Config = config;
        Save();
    }

    /// <summary>
    /// The JSON can contain null where the model does not expect it.
    /// </summary>
    private static string? Validate(AppConfig config)
    {
        if (config.Version > AppConfig.CurrentVersion)
            return "it comes from a more recent version of the app.";

        if (config.Version < 1 || config.ToneLists is null || config.Patterns is null || config.Songs is null)
            return "this is not a valid configuration file.";

        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var list in config.ToneLists)
        {
            if (list is null || string.IsNullOrWhiteSpace(list.Name) || list.Tones is null || list.Tones.Any(string.IsNullOrWhiteSpace))
                return "it contains an invalid list.";

            list.Name = list.Name.Trim();
            if (!names.Add(list.Name))
                return $"it contains several lists named '{list.Name}'.";
        }

        config.SampleDelay = Math.Clamp(config.SampleDelay, -AppConfig.MaxSampleDelay, AppConfig.MaxSampleDelay);
        config.ComputerKeysStart = Math.Clamp(config.ComputerKeysStart, AppConfig.MinComputerKeysStart, AppConfig.MaxComputerKeysStart) / 12 * 12;

        names.Clear();
        foreach (var pattern in config.Patterns)
        {
            if (!Normalize(pattern))
                return "it contains an invalid pattern.";

            if (!names.Add(pattern.Name))
                return $"it contains several patterns named '{pattern.Name}'.";
        }

        var patternNames = names.ToHashSet(StringComparer.OrdinalIgnoreCase);
        names.Clear();
        foreach (var song in config.Songs)
        {
            if (song is null || string.IsNullOrWhiteSpace(song.Name) || song.Patterns is null)
                return "it contains an invalid song.";

            song.Name = song.Name.Trim();
            if (!names.Add(song.Name))
                return $"it contains several songs named '{song.Name}'.";

            song.Patterns.RemoveAll(p => p is null || !patternNames.Contains(p));
        }

        return null;
    }

    /// <summary>
    /// Checks a pattern read from a file, and repairs what can be. Also used for the song files.
    /// </summary>
    public static bool Normalize([NotNullWhen(true)] Pattern? pattern)
    {
        if (pattern is null || string.IsNullOrWhiteSpace(pattern.Name)
            || pattern.Bpm is < Pattern.MinBpm or > Pattern.MaxBpm
            || pattern.PlayedRows is < 1 or > Pattern.RowCount
            || pattern.TrackSamples is null || pattern.TrackSamples.Count > Pattern.MaxColumns
            || pattern.Notes is null || !pattern.Notes.All(IsValid))
            return false;

        pattern.Name = pattern.Name.Trim();

        // The first patterns were saved without columns: all the notes are in the same one
        if (pattern.Notes.DistinctBy(n => (n.Row, n.Column)).Count() < pattern.Notes.Count)
        {
            pattern.Notes = Pattern.AssignColumns(pattern.Notes);
        }

        return true;
    }

    private static bool IsValid(PatternNote? note) => note is
    {
        Row: >= 0 and < Pattern.RowCount,
        Column: >= 0 and < Pattern.MaxColumns,
        Key: >= 0 and <= 127,
        Velocity: >= 1 and <= 127,
        Length: >= 1 and <= Pattern.RowCount
    };
}
