namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Modifies the notes of the active pattern. Each change is saved, and can be undone.
/// </summary>
public interface IPatternEditorService
{
    bool CanUndo { get; }

    PatternNote? GetNote(int row, int column);

    /// <summary>
    /// Writes a note in its cell. Returns the error, or null.
    /// </summary>
    /// <param name="moveSameKey">
    /// A key can be only once on a row. If it is in another column: true to move it, false to refuse the change.
    /// </param>
    string? SetNote(PatternNote note, bool moveSameKey);

    void RemoveNote(int row, int column);

    void ClearColumn(int column);

    /// <summary>
    /// Replaces all the notes, after a recording.
    /// </summary>
    void ReplaceNotes(Pattern pattern, List<PatternNote> notes, string? toneNum);

    void Undo();
}
