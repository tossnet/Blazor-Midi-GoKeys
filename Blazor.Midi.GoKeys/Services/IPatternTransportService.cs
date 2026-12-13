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
    /// Returns false if it could not start: the keyboard is not connected, and no track uses a sample.
    /// </summary>
    Task<bool> PlayAsync();

    /// <summary>
    /// Replaces the notes of one sound of the active pattern, unless nothing is played. The others are heard.
    /// Returns false if it could not start: the keyboard is not connected.
    /// </summary>
    /// <param name="tone">Tone in use, to recall it with the pattern</param>
    /// <param name="sampleId">Sound to record: a sample, or null for the GO:KEYS</param>
    Task<bool> RecordAsync(Tone? tone, string? sampleId);

    void Stop();
}
