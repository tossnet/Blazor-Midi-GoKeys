namespace Blazor.Midi.GoKeys.Services;

public class PatternEditorService(IAppConfigService configService, IPatternService patternService) : IPatternEditorService
{
    private const int MaxHistory = 100;

    // The lists of notes are replaced, never modified: the history only keeps the previous ones
    private readonly List<(List<PatternNote> Notes, List<string?> TrackSamples, string? ToneNum)> _history = [];
    private Pattern? _historyPattern;

    public bool CanUndo => _history.Count > 0 && ReferenceEquals(_historyPattern, patternService.Selected);

    public PatternNote? GetNote(int row, int column)
        => patternService.Selected?.Notes.FirstOrDefault(n => n.Row == row && n.Column == column);

    public string? SetNote(PatternNote note, bool moveSameKey)
    {
        var pattern = patternService.GetOrCreate();

        bool IsSameKey(PatternNote other) => other.Row == note.Row && other.Key == note.Key && other.Column != note.Column
            && pattern.GetSampleId(other.Column) == pattern.GetSampleId(note.Column);

        if (!moveSameKey && pattern.Notes.Any(IsSameKey))
            return "This note is already on the row, in another track.";

        if (pattern.Notes.Contains(note)) return null;

        var others = pattern.Notes.Where(n => (n.Row, n.Column) != (note.Row, note.Column) && !IsSameKey(n));
        Apply(pattern, [.. others, note], pattern.TrackSamples, pattern.ToneNum);
        return null;
    }

    public void RemoveNote(int row, int column) => RemoveAll(n => n.Row == row && n.Column == column);

    public void ClearColumn(int column) => RemoveAll(n => n.Column == column);

    public string? SetTrackSample(int column, string? sampleId)
    {
        var pattern = patternService.GetOrCreate();
        if (pattern.GetSampleId(column) == sampleId) return null;

        var otherKeys = pattern.Notes
            .Where(n => n.Column != column && pattern.GetSampleId(n.Column) == sampleId)
            .Select(n => (n.Row, n.Key))
            .ToHashSet();
        if (pattern.Notes.Any(n => n.Column == column && otherKeys.Contains((n.Row, n.Key))))
            return "Another track of this sound already plays some of these notes.";

        Apply(pattern, pattern.Notes, WithSample(pattern.TrackSamples, [column], sampleId), pattern.ToneNum);
        return null;
    }

    public void ReplaceNotes(Pattern pattern, string? sampleId, List<PatternNote> notes, string? toneNum)
    {
        var columns = pattern.GetColumnsFor(sampleId);
        notes = [.. Pattern.AssignColumns(notes).Where(n => n.Column < columns.Count).Select(n => n with { Column = columns[n.Column] })];

        var others = pattern.Notes.Where(n => pattern.GetSampleId(n.Column) != sampleId);
        Apply(pattern, [.. others, .. notes],
            WithSample(pattern.TrackSamples, notes.Select(n => n.Column), sampleId),
            sampleId is null ? toneNum : pattern.ToneNum);
    }

    private static List<string?> WithSample(List<string?> trackSamples, IEnumerable<int> columns, string? sampleId)
    {
        var samples = new string?[Pattern.MaxColumns];
        trackSamples.CopyTo(samples);
        foreach (var column in columns)
        {
            samples[column] = sampleId;
        }

        return [.. samples.Take(Array.FindLastIndex(samples, s => s is not null) + 1)];
    }

    public void Undo()
    {
        if (!CanUndo) return;

        (_historyPattern!.Notes, _historyPattern.TrackSamples, _historyPattern.ToneNum) = _history[^1];
        _history.RemoveAt(_history.Count - 1);
        configService.Save();
    }

    private void RemoveAll(Func<PatternNote, bool> predicate)
    {
        if (patternService.Selected is not Pattern pattern || !pattern.Notes.Any(predicate)) return;

        Apply(pattern, [.. pattern.Notes.Where(n => !predicate(n))], pattern.TrackSamples, pattern.ToneNum);
    }

    private void Apply(Pattern pattern, List<PatternNote> notes, List<string?> trackSamples, string? toneNum)
    {
        if (!ReferenceEquals(pattern, _historyPattern))
        {
            _history.Clear();
            _historyPattern = pattern;
        }

        if (_history.Count == MaxHistory)
        {
            _history.RemoveAt(0);
        }

        _history.Add((pattern.Notes, pattern.TrackSamples, pattern.ToneNum));
        pattern.Notes = notes;
        pattern.TrackSamples = trackSamples;
        pattern.ToneNum = toneNum;
        configService.Save();
    }
}
