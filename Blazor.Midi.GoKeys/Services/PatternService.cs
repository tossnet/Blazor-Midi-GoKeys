namespace Blazor.Midi.GoKeys.Services;

public class PatternService(IAppConfigService configService) : IPatternService
{
    public IReadOnlyList<Pattern> Patterns => configService.Config.Patterns;

    public Pattern? Selected => Find(configService.Config.SelectedPattern) ?? Patterns.FirstOrDefault();

    public string? Create(string name)
    {
        name = name.Trim();
        if (CheckName(name, null) is string error) return error;

        configService.Config.Patterns.Add(new Pattern { Name = name });
        Select(name);
        return null;
    }

    public Pattern GetOrCreate()
    {
        if (Selected is null)
        {
            Create("Pattern 1");
        }

        return Selected!;
    }

    public string? Rename(string name)
    {
        if (Selected is not Pattern pattern) return null;

        name = name.Trim();
        if (CheckName(name, pattern) is string error) return error;

        foreach (var song in configService.Config.Songs)
        {
            song.Patterns = [.. song.Patterns.Select(p => IsNamed(pattern, p) ? name : p)];
        }

        pattern.Name = name;
        Select(name);
        return null;
    }

    public void Delete()
    {
        if (Selected is not Pattern pattern) return;

        configService.Config.Patterns.Remove(pattern);
        RemoveUnknownFromSongs();
        configService.Config.SelectedPattern = Patterns.FirstOrDefault()?.Name;
        configService.Save();
    }

    public void Delete(IReadOnlyCollection<string> names)
    {
        configService.Config.Patterns.RemoveAll(p => names.Any(name => IsNamed(p, name)));
        RemoveUnknownFromSongs();
        configService.Config.SelectedPattern = Selected?.Name;
        configService.Save();
    }

    public void Select(string name)
    {
        configService.Config.SelectedPattern = name;
        configService.Save();
    }

    public void Follow(Pattern pattern) => configService.Config.SelectedPattern = pattern.Name;

    public void AddSong(List<Pattern> patterns, Song song)
    {
        configService.Config.Patterns.AddRange(patterns);
        configService.Config.Songs.Add(song);
        configService.Config.SelectedSong = song.Name;
        Select(patterns[0].Name);
    }

    public void RemoveModule(string module)
    {
        configService.Config.Patterns.RemoveAll(p => p.Module == module);
        configService.Config.Songs.RemoveAll(s => s.Module == module);
        RemoveUnknownFromSongs();
        configService.Config.SelectedPattern = Selected?.Name;
        configService.Save();
    }

    public void SetBpm(int bpm)
    {
        GetOrCreate().Bpm = Math.Clamp(bpm, Pattern.MinBpm, Pattern.MaxBpm);
        configService.Save();
    }

    public void SetPlayedRows(int count)
    {
        GetOrCreate().PlayedRows = Math.Clamp(count, 1, Pattern.RowCount);
        configService.Save();
    }

    private void RemoveUnknownFromSongs()
    {
        foreach (var song in configService.Config.Songs)
        {
            song.Patterns.RemoveAll(p => Find(p) is null);
        }
    }

    private Pattern? Find(string? name) => Patterns.FirstOrDefault(p => IsNamed(p, name));

    private static bool IsNamed(Pattern pattern, string? name)
        => string.Equals(pattern.Name, name, StringComparison.OrdinalIgnoreCase);

    private string? CheckName(string name, Pattern? renamed)
    {
        if (name.Length == 0) return "The name cannot be empty.";

        var existing = Find(name);
        return existing is null || existing == renamed ? null : $"A pattern named '{existing.Name}' already exists.";
    }
}
