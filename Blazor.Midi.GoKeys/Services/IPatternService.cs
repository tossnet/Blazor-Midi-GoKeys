namespace Blazor.Midi.GoKeys.Services;

public interface IPatternService
{
    IReadOnlyList<Pattern> Patterns { get; }

    /// <summary>
    /// Active pattern, null only when there is no pattern.
    /// </summary>
    Pattern? Selected { get; }

    /// <summary>
    /// Creates a pattern and selects it. Returns the error, or null.
    /// </summary>
    string? Create(string name);

    /// <summary>
    /// Returns the active pattern, after creating one if there is none.
    /// </summary>
    Pattern GetOrCreate();

    /// <summary>
    /// Renames the active pattern. Returns the error, or null.
    /// </summary>
    string? Rename(string name);

    /// <summary>
    /// Deletes the active pattern.
    /// </summary>
    void Delete();

    void Select(string name);

    /// <summary>
    /// Selects the pattern being played in a song. Not saved: it happens while playing, and would slow it down.
    /// </summary>
    void Follow(Pattern pattern);

    /// <summary>
    /// Adds the patterns of a module and its song, whose names must be free. Selects the song and its first pattern.
    /// </summary>
    void AddModule(List<Pattern> patterns, Song song);

    /// <summary>
    /// Deletes the song and all the patterns imported from a module (<see cref="Pattern.Module"/>).
    /// </summary>
    void RemoveModule(string module);

    /// <summary>
    /// Changes the tempo of the active pattern, within the allowed range. Creates a pattern if there is none.
    /// </summary>
    void SetBpm(int bpm);

    /// <summary>
    /// Changes the number of rows played in the active pattern, within the allowed range. Creates a pattern if there is none.
    /// </summary>
    void SetPlayedRows(int count);
}
