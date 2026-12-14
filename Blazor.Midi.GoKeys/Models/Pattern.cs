using Blazor.Midi.GoKeys.Services;

namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Notes recorded on a grid, as in a tracker: 4 bars of 4 beats, 4 rows per beat.
/// </summary>
public class Pattern
{
    // Also in Home.razor.ts
    public const int RowCount = 64;
    public const int RowsPerBeat = 4;

    public const int MinColumns = 4;
    public const int MaxColumns = 16;

    public const int MinBpm = 40;
    public const int MaxBpm = 300;
    public const int DefaultBpm = 120;

    public string Name { get; set; } = string.Empty;

    public int Bpm { get; set; } = DefaultBpm;

    /// <summary>
    /// The pattern ends after these rows. The notes of the next ones are kept, but not played.
    /// </summary>
    public int PlayedRows { get; set; } = RowCount;

    /// <summary>
    /// Name given to the Amiga module it was imported from, null for the other patterns.
    /// </summary>
    public string? Module { get; set; }

    /// <summary>
    /// Tone selected in the app when the pattern was recorded (<see cref="Tone.Num"/>), null if there was none.
    /// </summary>
    public string? ToneNum { get; set; }

    /// <summary>
    /// Sound of each track: <see cref="Sample.Id"/>, or null for the GO:KEYS. The last tracks can be missing.
    /// Do not modify the list, replace it.
    /// </summary>
    public List<string?> TrackSamples { get; set; } = [];

    public List<PatternNote> Notes { get; set; } = [];

    public string? GetSampleId(int column) => TrackSamples.ElementAtOrDefault(column);

    /// <summary>
    /// Columns where a sound can be recorded: its own ones, then those not used yet.
    /// </summary>
    public List<int> GetColumnsFor(string? sampleId)
    {
        var columns = Enumerable.Range(0, MaxColumns);
        var own = columns.Where(c => GetSampleId(c) == sampleId);
        var free = columns.Where(c => GetSampleId(c) is null && Notes.All(n => n.Column != c));

        return [.. own.Union(free)];
    }

    /// <summary>
    /// Puts the notes of each row side by side, from the lowest to the highest.
    /// </summary>
    public static List<PatternNote> AssignColumns(IEnumerable<PatternNote> notes)
        => [.. notes
            .GroupBy(n => n.Row)
            .OrderBy(g => g.Key)
            .SelectMany(g => g.OrderBy(n => n.Key).Take(MaxColumns).Select((n, i) => n with { Column = i }))];
}

/// <summary>
/// Do not modify a note: replace it, with <see cref="IPatternEditorService"/>.
/// </summary>
public record PatternNote
{
    public int Row { get; set; }
    public int Column { get; set; }
    public int Key { get; set; }
    public int Velocity { get; set; }

    /// <summary>
    /// Duration, in rows
    /// </summary>
    public int Length { get; set; } = 1;
}
