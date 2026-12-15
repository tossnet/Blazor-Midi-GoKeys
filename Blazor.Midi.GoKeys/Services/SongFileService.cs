using System.Text.Json;

namespace Blazor.Midi.GoKeys.Services;

public class SongFileService(IAppConfigService configService, IPatternService patternService, ISampleService sampleService,
    IModuleService moduleService) : ISongFileService
{
    public async Task ExportAsync(Song song)
    {
        var patterns = song.Patterns
            .Select(name => patternService.Patterns.FirstOrDefault(p => string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase)))
            .OfType<Pattern>()
            .Distinct()
            .ToList();

        // A sample deleted from this browser stays missing
        var samples = patterns
            .SelectMany(p => p.TrackSamples)
            .Distinct()
            .Select(sampleService.Find)
            .OfType<Sample>()
            .ToList();

        var file = new SongFile { Song = song, Patterns = patterns, Samples = samples };
        await sampleService.ExportSongFileAsync(GetFileName(song.Name), JsonSerializer.Serialize(file, SongFileJsonContext.Default.SongFile));
    }

    public async Task<ModuleImport> ImportAsync(string fileName, string? json)
    {
        try
        {
            if (Parse(json) is not SongFile file)
                return new ModuleImport(false, $"'{fileName}' was not imported: this is not a valid song file.");

            if (file.Version > SongFile.CurrentVersion)
                return new ModuleImport(false, $"'{fileName}' was not imported: it comes from a more recent version of the app.");

            return await AddAsync(fileName, file);
        }
        finally
        {
            sampleService.ClearPendingAudio();
        }
    }

    private async Task<ModuleImport> AddAsync(string fileName, SongFile file)
    {
        // Each module of the file gets a free name, as a new import
        var modules = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string? GetModule(string? module)
        {
            if (module is null) return null;
            if (!modules.TryGetValue(module, out var name))
            {
                name = FreeName.Get(module, n => moduleService.IsNameUsed(n) || modules.ContainsValue(n));
                modules.Add(module, name);
            }

            return name;
        }

        var samples = new Dictionary<string, Sample>();
        foreach (var source in file.Samples.DistinctBy(s => s.Id))
        {
            var sample = source with
            {
                Id = Guid.NewGuid().ToString(),
                Name = FreeName.Get(source.Name.Trim(), n => sampleService.CheckName(n) is not null),
                Module = GetModule(source.Module)
            };

            if (!await sampleService.ImportFromFileAsync(sample, source.Id))
            {
                await DeleteSamplesAsync(samples.Values);
                return new ModuleImport(false, $"'{fileName}' was not imported: its samples could not be saved in this browser.");
            }

            samples.Add(source.Id, sample);
        }

        var patternNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var pattern in file.Patterns)
        {
            var name = FreeName.Get(pattern.Name, n => patternService.Patterns.Any(p => string.Equals(p.Name, n, StringComparison.OrdinalIgnoreCase))
                || patternNames.Values.Contains(n, StringComparer.OrdinalIgnoreCase));
            patternNames.Add(pattern.Name, name);
            pattern.Name = name;
            pattern.Module = GetModule(pattern.Module);
            pattern.TrackSamples = [.. pattern.TrackSamples.Select(id => id is not null && samples.TryGetValue(id, out var sample) ? sample.Id : null)];
        }

        var song = new Song
        {
            Name = FreeName.Get(file.Song.Name, n => configService.Config.Songs.Any(s => string.Equals(s.Name, n, StringComparison.OrdinalIgnoreCase))),
            Module = GetModule(file.Song.Module),
            Patterns = [.. file.Song.Patterns.Where(patternNames.ContainsKey).Select(p => patternNames[p])]
        };

        // When nothing can be saved, the user already knows it
        var couldSave = configService.StorageError is null;
        var previousPattern = patternService.Selected?.Name;
        var previousSong = configService.Config.SelectedSong;

        patternService.AddSong(file.Patterns, song);

        if (couldSave && configService.StorageError is not null)
        {
            configService.Config.Songs.Remove(song);
            configService.Config.Patterns.RemoveAll(file.Patterns.Contains);
            configService.Config.SelectedSong = previousSong;
            configService.Config.SelectedPattern = previousPattern;
            configService.Save();
            await DeleteSamplesAsync(samples.Values);

            return new ModuleImport(false, $"'{fileName}' was not imported: there is not enough space in the browser storage. Delete some patterns first.");
        }

        var message = $"'{song.Name}' is imported: {file.Patterns.Count} pattern(s), {samples.Count} sample(s).";
        if (file.Samples.Count > samples.Count)
        {
            message += $" {file.Samples.Count - samples.Count} sample(s) are missing from the file.";
        }

        return new ModuleImport(true, message);
    }

    /// <summary>
    /// Null if the file cannot be used. Also checks what the JSON can contain where the model does not expect it.
    /// </summary>
    private static SongFile? Parse(string? json)
    {
        if (json is null) return null;

        SongFile? file;
        try
        {
            file = JsonSerializer.Deserialize(json, SongFileJsonContext.Default.SongFile);
        }
        catch (JsonException)
        {
            return null;
        }

        if (file is null || file.Format != SongFile.FormatName || file.Version < 1
            || file.Song is not { Patterns: not null } song || string.IsNullOrWhiteSpace(song.Name)
            || file.Patterns is null || file.Samples is null
            || file.Samples.Any(s => s is null || string.IsNullOrWhiteSpace(s.Id) || string.IsNullOrWhiteSpace(s.Name)
                || s.RootKey is < 0 or > 127 || s.Volume is < 0 or > 100))
            return null;

        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var pattern in file.Patterns)
        {
            if (!AppConfigService.Normalize(pattern) || !names.Add(pattern.Name)) return null;
        }

        song.Name = song.Name.Trim();
        song.Patterns.RemoveAll(p => p is null || !names.Contains(p));
        return song.Patterns.Count > 0 ? file : null;
    }

    private async Task DeleteSamplesAsync(IEnumerable<Sample> samples)
    {
        foreach (var sample in samples.ToList())
        {
            await sampleService.DeleteAsync(sample);
        }
    }

    /// <summary>
    /// Without the characters that Windows does not accept in a file name
    /// </summary>
    private static string GetFileName(string songName)
        => string.Concat(songName.Select(c => "<>:\"/\\|?*".Contains(c) || char.IsControl(c) ? '_' : c)) + SongFile.Extension;
}
