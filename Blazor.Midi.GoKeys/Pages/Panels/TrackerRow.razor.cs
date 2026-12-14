using Microsoft.AspNetCore.Components;

namespace Blazor.Midi.GoKeys.Pages;

/// <summary>
/// Row of the tracker. Rendered only when it changes: the current row moves up to 16 times per second.
/// </summary>
public partial class TrackerRow
{
    private (IReadOnlyList<PatternNote?> Notes, bool IsCurrent, bool IsPlayed, int? CursorColumn)? _previous;
    private bool _shouldRender;

    /// <summary />
    [Parameter, EditorRequired]
    public int Row { get; set; }

    /// <summary>
    /// One item per column, null when the cell is empty
    /// </summary>
    [Parameter, EditorRequired]
    public IReadOnlyList<PatternNote?> Notes { get; set; } = [];

    /// <summary>
    /// Row on the bar in the middle of the grid: being played or recorded, or with the cursor
    /// </summary>
    [Parameter]
    public bool IsCurrent { get; set; }

    /// <summary>
    /// False after the end of the pattern
    /// </summary>
    [Parameter]
    public bool IsPlayed { get; set; } = true;

    /// <summary>
    /// Null when the cursor is on another row
    /// </summary>
    [Parameter]
    public int? CursorColumn { get; set; }

    /// <summary />
    [Parameter]
    public EventCallback<(int Row, int Column)> OnCellClick { get; set; }

    /// <summary />
    protected override void OnParametersSet()
    {
        _shouldRender = _previous is not { } previous
            || previous.IsCurrent != IsCurrent
            || previous.IsPlayed != IsPlayed
            || previous.CursorColumn != CursorColumn
            || !previous.Notes.SequenceEqual(Notes);

        _previous = (Notes, IsCurrent, IsPlayed, CursorColumn);
    }

    /// <summary />
    protected override bool ShouldRender() => _shouldRender;

    private string? RowClass
        => IsCurrent ? "current"
         : !IsPlayed ? "unplayed"
         : Row % Pattern.RowsPerBeat == 0 ? "beat"
         : null;

    /// <summary />
    private string GetCellClass(int column) => column == CursorColumn ? "cell cursor" : "cell";

    /// <summary>
    /// Note and volume, in hexadecimal as in all the trackers
    /// </summary>
    private static string FormatNote(PatternNote? note)
        => note is null ? "--- --" : $"{GetNoteName(note.Key)} {note.Velocity:X2}";

    /// <summary />
    public static string GetNoteName(int key)
    {
        string[] noteNames = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };

        // Calculer l'octave (chaque octave contient 12 notes)
        int octave = (key / 12) + 1;

        // Calculer quelle note dans l'octave (0-11)
        int noteIndex = key % 12;

        if (noteNames[noteIndex].Length == 1)
        {
            return $"{noteNames[noteIndex]}-{octave}";
        }

        return $"{noteNames[noteIndex]}{octave}";
    }
}
