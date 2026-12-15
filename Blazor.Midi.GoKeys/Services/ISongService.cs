namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Library of songs. When a pattern is renamed or deleted, <see cref="IPatternService"/> updates the songs.
/// </summary>
public interface ISongService
{
    IReadOnlyList<Song> Songs { get; }

    /// <summary>
    /// Active song, null only when there is no song.
    /// </summary>
    Song? Selected { get; }

    /// <summary>
    /// Position in the active song where the playback starts.
    /// </summary>
    int StartIndex { get; set; }

    /// <summary>
    /// Creates a song and selects it. Returns the error, or null.
    /// </summary>
    string? Create(string name);

    /// <summary>
    /// Renames the active song. Returns the error, or null.
    /// </summary>
    string? Rename(string name);

    /// <summary>
    /// Distinct patterns of the active song that no other song uses.
    /// </summary>
    IReadOnlyList<string> OwnPatterns { get; }

    /// <summary>
    /// Deletes the active song, and its <see cref="OwnPatterns"/> if asked.
    /// </summary>
    void Delete(bool withPatterns);

    void Select(string name);

    /// <summary>
    /// Adds a pattern at the end of the active song.
    /// </summary>
    void AddPattern(string name);

    void RemovePatternAt(int index);

    /// <param name="offset">-1 to move it up, 1 to move it down</param>
    void MovePattern(int index, int offset);
}
