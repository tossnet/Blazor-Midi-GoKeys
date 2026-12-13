namespace Blazor.Midi.GoKeys.Services;

public class PatternEditorService(IAppConfigService configService, IPatternService patternService) : IPatternEditorService
{
    private const int MaxHistory = 100;

    // The lists of notes are replaced, never modified: the history only keeps the previous ones
    private readonly List<(List<PatternNote> Notes, string? ToneNum)> _history = [];
    private Pattern? _historyPattern;

    public bool CanUndo => _history.Count > 0 && ReferenceEquals(_historyPattern, patternService.Selected);

    public PatternNote? GetNote(int row, int column)
        => patternService.Selected?.Notes.FirstOrDefault(n => n.Row == row && n.Column == column);

    public string? SetNote(PatternNote note, bool moveSameKey)
    {
        var pattern = patternService.GetOrCreate();

        if (!moveSameKey && pattern.Notes.Any(n => n.Row == note.Row && n.Key == note.Key && n.Column != note.Column))
            return "This note is already on the row, in another track.";

        if (pattern.Notes.Contains(note)) return null;

        Apply(pattern, [.. pattern.Notes.Where(n => n.Row != note.Row || (n.Column != note.Column && n.Key != note.Key)), note]);
        return null;
    }

    public void RemoveNote(int row, int column) => RemoveAll(n => n.Row == row && n.Column == column);

    public void ClearColumn(int column) => RemoveAll(n => n.Column == column);

    public void ReplaceNotes(Pattern pattern, List<PatternNote> notes, string? toneNum) => Apply(pattern, notes, toneNum);

    public void Undo()
    {
        if (!CanUndo) return;

        (_historyPattern!.Notes, _historyPattern.ToneNum) = _history[^1];
        _history.RemoveAt(_history.Count - 1);
        configService.Save();
    }

    private void RemoveAll(Func<PatternNote, bool> predicate)
    {
        if (patternService.Selected is not Pattern pattern || !pattern.Notes.Any(predicate)) return;

        Apply(pattern, [.. pattern.Notes.Where(n => !predicate(n))]);
    }

    private void Apply(Pattern pattern, List<PatternNote> notes) => Apply(pattern, notes, pattern.ToneNum);

    private void Apply(Pattern pattern, List<PatternNote> notes, string? toneNum)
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

        _history.Add((pattern.Notes, pattern.ToneNum));
        pattern.Notes = notes;
        pattern.ToneNum = toneNum;
        configService.Save();
    }
}
