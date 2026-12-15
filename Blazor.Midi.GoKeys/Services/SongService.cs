namespace Blazor.Midi.GoKeys.Services;

public class SongService(IAppConfigService configService, IPatternService patternService) : ISongService
{
    private int _startIndex;
    private Song? _startIndexSong;

    public IReadOnlyList<Song> Songs => configService.Config.Songs;

    public Song? Selected => Find(configService.Config.SelectedSong) ?? Songs.FirstOrDefault();

    // Belongs to one song. Its patterns can also be deleted from the tracker
    public int StartIndex
    {
        get => Selected is Song song && ReferenceEquals(song, _startIndexSong) && _startIndex < song.Patterns.Count ? _startIndex : 0;
        set
        {
            _startIndexSong = Selected;
            _startIndex = value;
        }
    }

    public string? Create(string name)
    {
        name = name.Trim();
        if (CheckName(name, null) is string error) return error;

        configService.Config.Songs.Add(new Song { Name = name });
        Select(name);
        return null;
    }

    public string? Rename(string name)
    {
        if (Selected is not Song song) return null;

        name = name.Trim();
        if (CheckName(name, song) is string error) return error;

        song.Name = name;
        Select(name);
        return null;
    }

    public IReadOnlyList<string> OwnPatterns
        => Selected is Song song
            ? [.. song.Patterns
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Where(p => !Songs.Any(s => s != song && s.Patterns.Contains(p, StringComparer.OrdinalIgnoreCase)))]
            : [];

    public void Delete(bool withPatterns)
    {
        if (Selected is not Song song) return;

        var patterns = withPatterns ? OwnPatterns : [];
        configService.Config.Songs.Remove(song);
        configService.Config.SelectedSong = Songs.FirstOrDefault()?.Name;

        // Also saves the songs
        if (patterns.Count > 0)
        {
            patternService.Delete(patterns);
        }
        else
        {
            configService.Save();
        }
    }

    public void Select(string name)
    {
        configService.Config.SelectedSong = name;
        configService.Save();
    }

    public void AddPattern(string name)
    {
        if (Selected is not Song song) return;

        song.Patterns.Add(name);
        configService.Save();
    }

    public void RemovePatternAt(int index)
    {
        if (Selected is not Song song) return;

        var start = StartIndex;
        song.Patterns.RemoveAt(index);
        StartIndex = index < start ? start - 1 : start;
        configService.Save();
    }

    public void MovePattern(int index, int offset)
    {
        var target = index + offset;
        if (Selected is not Song song || target < 0 || target >= song.Patterns.Count) return;

        (song.Patterns[index], song.Patterns[target]) = (song.Patterns[target], song.Patterns[index]);

        // The start stays on the same pattern
        if (StartIndex == index)
        {
            StartIndex = target;
        }
        else if (StartIndex == target)
        {
            StartIndex = index;
        }

        configService.Save();
    }

    private Song? Find(string? name)
        => Songs.FirstOrDefault(s => string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase));

    private string? CheckName(string name, Song? renamed)
    {
        if (name.Length == 0) return "The name cannot be empty.";

        var existing = Find(name);
        return existing is null || existing == renamed ? null : $"A song named '{existing.Name}' already exists.";
    }
}
