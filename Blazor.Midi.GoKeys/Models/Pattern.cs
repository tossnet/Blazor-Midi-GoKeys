namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Notes recorded on a grid, as in a tracker: 4 bars of 4 beats, 4 rows per beat.
/// </summary>
public class Pattern
{
    // Also in Home.razor.ts
    public const int RowCount = 64;
    public const int RowsPerBeat = 4;

    public const int MinBpm = 40;
    public const int MaxBpm = 240;
    public const int DefaultBpm = 120;

    public string Name { get; set; } = string.Empty;

    public int Bpm { get; set; } = DefaultBpm;

    /// <summary>
    /// Tone selected in the app when the pattern was recorded (<see cref="Tone.Num"/>), null if there was none.
    /// </summary>
    public string? ToneNum { get; set; }

    public List<PatternNote> Notes { get; set; } = [];
}

public class PatternNote
{
    public int Row { get; set; }
    public int Key { get; set; }
    public int Velocity { get; set; }

    /// <summary>
    /// Duration, in rows
    /// </summary>
    public int Length { get; set; } = 1;
}
