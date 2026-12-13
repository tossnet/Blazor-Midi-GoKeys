using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

public partial class TrackerPanel : IDisposable
{
    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private IToneService ToneService { get; set; } = default!;
    [Inject] private IPatternService PatternService { get; set; } = default!;
    [Inject] private IPatternEditorService EditorService { get; set; } = default!;
    [Inject] private IPatternTransportService Transport { get; set; } = default!;

    /// <summary>
    /// Gives the tone in use. A function: the parameters of the panel are only set when it is opened.
    /// </summary>
    [Parameter]
    public Func<Tone?>? GetCurrentTone { get; set; }

    /// <summary>
    /// Selects the tone of the pattern, before playing it
    /// </summary>
    [Parameter]
    public EventCallback<Tone> OnToneRecallCallback { get; set; }

    private bool IsRunning => Transport.State != TransportState.Stopped;

    private int? _scrolledRow;
    private bool _isStartRefused;

    private IJSInProcessObjectReference? _midiModule;
    private DotNetObjectReference<TrackerPanel>? _dotNetRef;
    private ElementReference _grid;

    private int _cursorRow;
    private int _cursorColumn;
    private bool _scrollToCursor;
    private bool _isEditing;
    private string? _editError;

    // Chord being written: keys still held, and column of the next one
    private readonly HashSet<int> _heldKeys = [];
    private int _chordColumn;

    /// <summary />
    private PatternNote? CurrentNote => EditorService.GetNote(_cursorRow, _cursorColumn);

    /// <summary />
    private bool IsTrackEmpty => !Transport.Notes.Any(n => n.Column == _cursorColumn);

    /// <summary />
    private int ColumnCount => Transport.Notes.Select(n => n.Column + 1).Append(Pattern.MinColumns).Max();

    /// <summary />
    protected override void OnInitialized()
    {
        ConfigService.Changed += Refresh;
        Transport.Changed += Refresh;
    }

    /// <summary />
    private void Refresh()
    {
        // The new pattern can have fewer tracks
        _cursorColumn = Math.Min(_cursorColumn, ColumnCount - 1);

        if (IsRunning)
        {
            // The release of these keys will not be received
            _heldKeys.Clear();
        }

        StateHasChanged();
    }

    /// <summary />
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (Transport.Row != _scrolledRow)
        {
            _scrolledRow = Transport.Row;

            if (_scrolledRow >= 0)
            {
                ScrollTo(".channel-list .current");
            }
        }

        if (_scrollToCursor)
        {
            _scrollToCursor = false;
            ScrollTo(".channel-list .cursor");
        }

        if (firstRender)
        {
            await using var module = await js.InvokeAsync<IJSObjectReference>("import", "./Pages/Panels/TrackerPanel.razor.js");
            await module.InvokeVoidAsync("preventGridScroll", _grid);
        }
    }

    /// <summary />
    private void ScrollTo(string selector)
    {
        using var item = js.Invoke<IJSInProcessObjectReference>("document.querySelector", selector);
        item.InvokeVoid("scrollIntoView", new { block = "nearest", inline = "nearest" });
    }

    /// <summary />
    private async Task RecordAsync()
    {
        if (PatternService.Selected is { Notes.Count: > 0 } pattern
            && !js.Invoke<bool>("confirm", $"Replace the notes of the pattern '{pattern.Name}'?"))
        {
            return;
        }

        _isStartRefused = !await Transport.RecordAsync(GetCurrentTone?.Invoke());
    }

    /// <summary />
    private async Task PlayOrStopAsync()
    {
        if (IsRunning)
        {
            Transport.Stop();
            return;
        }

        if (PatternService.Selected?.ToneNum is string num && ToneService.GetToneByNum(num) is Tone tone)
        {
            await OnToneRecallCallback.InvokeAsync(tone);
        }

        _isStartRefused = !await Transport.PlayAsync();
    }

    /// <summary />
    private void OnPatternChanged(ChangeEventArgs e) => PatternService.Select(e.Value?.ToString() ?? string.Empty);

    /// <summary />
    private void CreatePattern() => js.AskName("Name of the new pattern:", string.Empty, PatternService.Create);

    /// <summary />
    private void RenamePattern() => js.AskName("New name of the pattern:", PatternService.Selected!.Name, PatternService.Rename);

    /// <summary />
    private void DeletePattern()
    {
        if (js.Invoke<bool>("confirm", $"Delete the pattern '{PatternService.Selected!.Name}'?"))
        {
            PatternService.Delete();
        }
    }

    /// <summary />
    private string? GetMessage()
    {
        if (Transport.State == TransportState.Recording)
        {
            return Transport.Row switch
            {
                null => "Get ready...",
                // Count-in: 4, 3, 2, 1
                < 0 => $"Get ready: {(Pattern.RowsPerBeat - 1 - Transport.Row) / Pattern.RowsPerBeat}",
                _ => "Recording..."
            };
        }

        if (_isStartRefused) return "Connect the keyboard first, or press \"demo\".";
        if (ConfigService.StorageError is not null) return ConfigService.StorageError;

        return Transport.Notes.Count == 0 ? "Press \"record\", then play after the count-in." : null;
    }

    /// <summary>
    /// Notes of each row, by column
    /// </summary>
    private IEnumerable<(int Row, PatternNote?[] Notes)> GetRows()
    {
        var notes = Transport.Notes.ToLookup(n => n.Row);
        var columnCount = ColumnCount;

        for (var row = 0; row < Pattern.RowCount; row++)
        {
            var cells = new PatternNote?[columnCount];
            foreach (var note in notes[row])
            {
                cells[note.Column] = note;
            }

            yield return (row, cells);
        }
    }

    /// <summary />
    private void OnCellClick((int Row, int Column) cell) => MoveCursor(cell.Row, cell.Column);

    /// <summary>
    /// The cursor goes from the last row to the first one, as in all the trackers
    /// </summary>
    private void MoveCursor(int row, int column)
    {
        _cursorRow = (row + Pattern.RowCount) % Pattern.RowCount;
        _cursorColumn = Math.Clamp(column, 0, ColumnCount - 1);
        _scrollToCursor = !IsRunning;
        _editError = null;
        _heldKeys.Clear();
    }

    /// <summary />
    private void OnGridKeyDown(KeyboardEventArgs e)
    {
        if (IsRunning) return;

        switch (e.Key)
        {
            case "ArrowUp": MoveCursor(_cursorRow - 1, _cursorColumn); break;
            case "ArrowDown": MoveCursor(_cursorRow + 1, _cursorColumn); break;
            case "ArrowLeft": MoveCursor(_cursorRow, _cursorColumn - 1); break;
            case "ArrowRight": MoveCursor(_cursorRow, _cursorColumn + 1); break;
            case "PageUp": MoveCursor(Math.Max(0, _cursorRow - 16), _cursorColumn); break;
            case "PageDown": MoveCursor(Math.Min(Pattern.RowCount - 1, _cursorRow + 16), _cursorColumn); break;
            case "Delete" or "Backspace": EraseNote(); break;
            case "z" or "Z" when e.CtrlKey || e.MetaKey: EditorService.Undo(); break;
        }
    }

    /// <summary />
    private async Task ToggleEditingAsync()
    {
        var module = await GetMidiModuleAsync();
        _dotNetRef ??= DotNetObjectReference.Create(this);

        _isEditing = !_isEditing;
        _heldKeys.Clear();
        module.InvokeVoid("setNoteListener", _isEditing ? _dotNetRef : null);
    }

    /// <summary>
    /// Same URL as in Home: it is the same module instance, with the connected keyboard
    /// </summary>
    private async Task<IJSInProcessObjectReference> GetMidiModuleAsync()
        => _midiModule ??= await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Home.razor.js");

    /// <summary>
    /// Note played while editing. The keys pressed together are written on the same row.
    /// </summary>
    [JSInvokable]
    public void OnNoteOn(int key, int velocity)
    {
        _chordColumn = _heldKeys.Count == 0 ? _cursorColumn : _chordColumn + 1;
        _heldKeys.Add(key);

        if (_chordColumn < Pattern.MaxColumns)
        {
            var length = EditorService.GetNote(_cursorRow, _chordColumn)?.Length ?? 1;
            _editError = EditorService.SetNote(
                new PatternNote { Row = _cursorRow, Column = _chordColumn, Key = key, Velocity = velocity, Length = length },
                moveSameKey: true);
        }

        StateHasChanged();
    }

    /// <summary />
    [JSInvokable]
    public void OnNoteOff(int key)
    {
        if (!_heldKeys.Remove(key) || _heldKeys.Count > 0) return;

        MoveCursor(_cursorRow + 1, _cursorColumn);
        StateHasChanged();
    }

    /// <summary />
    private Task TransposeAsync(int semitones) => ChangeNoteAsync(note => note with { Key = note.Key + semitones });

    /// <summary />
    private Task SetVelocityAsync(int velocity) => ChangeNoteAsync(note => note with { Velocity = Math.Clamp(velocity, 1, 127) });

    /// <summary>
    /// Changes the note under the cursor, and plays it
    /// </summary>
    private async Task ChangeNoteAsync(Func<PatternNote, PatternNote> change)
    {
        if (CurrentNote is not PatternNote note) return;

        note = change(note);
        _editError = EditorService.SetNote(note, moveSameKey: false);

        if (_editError is null)
        {
            (await GetMidiModuleAsync()).InvokeVoid("previewNote", note.Key, note.Velocity);
        }
    }

    /// <summary />
    private void SetLength(int length)
    {
        if (CurrentNote is PatternNote note)
        {
            _editError = EditorService.SetNote(note with { Length = Math.Clamp(length, 1, Pattern.RowCount - note.Row) }, moveSameKey: false);
        }
    }

    /// <summary />
    private void EraseNote()
    {
        _editError = null;
        EditorService.RemoveNote(_cursorRow, _cursorColumn);
    }

    /// <summary />
    private void ClearTrack()
    {
        if (js.Invoke<bool>("confirm", $"Erase all the notes of the track {_cursorColumn + 1}?"))
        {
            EditorService.ClearColumn(_cursorColumn);
        }
    }

    /// <summary />
    public void Dispose()
    {
        ConfigService.Changed -= Refresh;
        Transport.Changed -= Refresh;

        if (_isEditing)
        {
            _midiModule?.InvokeVoid("setNoteListener", null as object);
        }

        _midiModule?.Dispose();
        _dotNetRef?.Dispose();
    }
}
