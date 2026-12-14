namespace Blazor.Midi.GoKeys.Services;

public enum TransportState
{
    Stopped,
    Playing,
    Recording
}

/// <summary>
/// Records and plays the active pattern. Keeps running when its panel is closed.
/// </summary>
public interface IPatternTransportService
{
    TransportState State { get; }

    /// <summary>
    /// Current row. Negative during the count-in of a recording, null when stopped.
    /// </summary>
    int? Row { get; }

    /// <summary>
    /// Position in the song being played, null when it is not a song.
    /// </summary>
    int? SongIndex { get; }

    bool IsLooping { get; set; }

    /// <summary>
    /// Notes of the active pattern, with those of the recording in progress.
    /// </summary>
    IReadOnlyList<PatternNote> Notes { get; }

    /// <summary>
    /// Raised when the state, the row or the notes change.
    /// </summary>
    event Action? Changed;

    /// <summary>
    /// Raised when a song changes the tone of the keyboard.
    /// </summary>
    event Action<Tone>? ToneChanged;

    /// <summary>
    /// Returns false if it could not start: the keyboard is not connected, and no track uses a sample.
    /// </summary>
    Task<bool> PlayAsync();

    /// <summary>
    /// Plays the patterns of a song, with their tones. The active pattern is always the one being played.
    /// Returns false if it could not start, as <see cref="PlayAsync"/>, or if all the patterns are empty.
    /// </summary>
    Task<bool> PlaySongAsync(Song song, int startIndex);

    /// <summary>
    /// Replaces the notes of one sound of the active pattern, unless nothing is played. The others are heard.
    /// Returns false if it could not start: the keyboard is not connected.
    /// </summary>
    /// <param name="tone">Tone in use, to recall it with the pattern</param>
    /// <param name="sampleId">Sound to record: a sample, or null for the GO:KEYS</param>
    Task<bool> RecordAsync(Tone? tone, string? sampleId);

    void Stop();
}
