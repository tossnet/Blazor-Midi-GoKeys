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
    /// A key can be only once on a row, for the same sound. If it is in another column: true to move it, false to refuse the change.
    /// </param>
    string? SetNote(PatternNote note, bool moveSameKey);

    void RemoveNote(int row, int column);

    void ClearColumn(int column);

    /// <summary>
    /// Changes the sound of a track: a sample, or null for the GO:KEYS. Returns the error, or null.
    /// </summary>
    string? SetTrackSample(int column, string? sampleId);

    /// <summary>
    /// Replaces all the notes of a sound, after a recording.
    /// </summary>
    /// <param name="toneNum">Tone to recall, only used for the GO:KEYS</param>
    void ReplaceNotes(Pattern pattern, string? sampleId, List<PatternNote> notes, string? toneNum);

    void Undo();
}
