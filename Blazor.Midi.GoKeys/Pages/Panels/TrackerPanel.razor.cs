using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

public partial class TrackerPanel : IDisposable
{
    private const string ModuleInputId = "module-file";
    private const long MaxModuleSize = 8 * 1024 * 1024;

    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private IToneService ToneService { get; set; } = default!;
    [Inject] private ISampleService SampleService { get; set; } = default!;
    [Inject] private IPatternService PatternService { get; set; } = default!;
    [Inject] private IModuleService ModuleService { get; set; } = default!;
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

    /// <summary>
    /// Row in the middle of the grid: the one being played (the first one during the count-in), or the one of the cursor
    /// </summary>
    private int CurrentRow => IsRunning ? Math.Max(0, Transport.Row ?? 0) : _cursorRow;

    private int? _centeredRow;
    private int? _meteredRow;
    private bool _isStartRefused;

    private int _inputKey;
    private bool _isImporting;
    private ModuleImport? _moduleImport;

    private IJSInProcessObjectReference? _module;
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

    private string? _listenedSampleId;
    private string? _pianoSampleId;
    private bool _isDisposed;

    /// <summary />
    private PatternNote? CurrentNote => EditorService.GetNote(_cursorRow, _cursorColumn);

    /// <summary />
    private bool IsTrackEmpty => !Transport.Notes.Any(n => n.Column == _cursorColumn);

    /// <summary />
    private int ColumnCount
    {
        get
        {
            // One more than those used, to add a track
            var usedCount = Transport.Notes.Select(n => n.Column + 1)
                .Append(PatternService.Selected?.TrackSamples.Count ?? 0)
                .Max();
            return Math.Clamp(usedCount + 1, Pattern.MinColumns, Pattern.MaxColumns);
        }
    }

    /// <summary />
    private bool HasSamples => PatternService.Selected?.TrackSamples.Count > 0;

    /// <summary />
    private string? CurrentSampleId => GetSampleId(_cursorColumn);

    /// <summary />
    private string? GetSampleId(int column) => PatternService.Selected?.GetSampleId(column);

    /// <summary />
    private string GetSoundName(string? sampleId)
        => sampleId is null ? "GO:KEYS" : SampleService.Find(sampleId)?.Name ?? "Missing sample";

    /// <summary />
    protected override void OnInitialized()
    {
        ConfigService.Changed += Refresh;
        Transport.Changed += Refresh;
        SampleService.Changed += Refresh;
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
        if (CurrentRow != _centeredRow)
        {
            _centeredRow = CurrentRow;
            _module?.InvokeVoid("centerCurrentRow", _grid);
        }

        if (Transport.Row != _meteredRow)
        {
            _meteredRow = Transport.Row;
            HitMeters();
        }

        if (_isEditing && _listenedSampleId != CurrentSampleId)
        {
            ListenToNotes();
        }

        UpdatePianoSound();

        if (_scrollToCursor)
        {
            _scrollToCursor = false;
            ScrollToCursor();
        }

        if (firstRender)
        {
            var module = await GetModuleAsync();
            _dotNetRef ??= DotNetObjectReference.Create(this);
            module.InvokeVoid("initGrid", _grid, _dotNetRef);

            await GetMidiModuleAsync();
            UpdatePianoSound();
            UpdateComputerKeys();
        }
    }

    /// <summary>
    /// Raises the VU meters of the tracks that have a note on the row being played
    /// </summary>
    private void HitMeters()
    {
        if (_module is null) return;

        var velocities = new int[ColumnCount];
        foreach (var note in Transport.Notes.Where(n => n.Row == _meteredRow))
        {
            velocities[note.Column] = note.Velocity;
        }

        if (velocities.Any(v => v > 0))
        {
            _module.InvokeVoid("hitMeters", _grid, velocities);
        }
    }

    /// <summary>
    /// The on-screen piano plays the sound of the track
    /// </summary>
    private void UpdatePianoSound()
    {
        // The panel can be closed while the module is loading
        if (_isDisposed || _midiModule is null || _pianoSampleId == CurrentSampleId) return;

        _pianoSampleId = CurrentSampleId;
        _midiModule.InvokeVoid("setPianoSample", _pianoSampleId);
    }

    /// <summary>
    /// Shows the track of the cursor: its row is already visible
    /// </summary>
    private void ScrollToCursor()
    {
        using var item = js.Invoke<IJSInProcessObjectReference?>("document.querySelector", ".channel-list .cursor");
        item?.InvokeVoid("scrollIntoView", new { block = "nearest", inline = "nearest" });
    }

    /// <summary />
    private async Task RecordAsync()
    {
        var sampleId = CurrentSampleId;

        if (PatternService.Selected is Pattern pattern && pattern.Notes.Any(n => pattern.GetSampleId(n.Column) == sampleId)
            && !js.Invoke<bool>("confirm", $"Replace the notes played by '{GetSoundName(sampleId)}' in the pattern '{pattern.Name}'?"))
        {
            return;
        }

        _isStartRefused = !await Transport.RecordAsync(GetCurrentTone?.Invoke(), sampleId);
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
    private void OnPatternChanged(ChangeEventArgs e)
    {
        _moduleImport = null;
        PatternService.Select(e.Value?.ToString() ?? string.Empty);
    }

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
    private async Task ExportAsync()
    {
        if (PatternService.Selected is not Pattern pattern) return;

        var tone = pattern.ToneNum is string num ? ToneService.GetToneByNum(num) : null;
        var file = MidiFileWriter.Write(pattern, tone, GetSoundName);

        (await GetModuleAsync()).InvokeVoid("downloadMidi", $"{pattern.Name}.mid", file);
    }

    /// <summary />
    private async Task OpenFilePickerAsync() => (await GetModuleAsync()).InvokeVoid("openFilePicker", ModuleInputId);

    /// <summary />
    private async Task ImportAsync(InputFileChangeEventArgs e)
    {
        _moduleImport = null;

        if (e.File.Size > MaxModuleSize)
        {
            _moduleImport = new ModuleImport(false, $"'{e.File.Name}' is too big to be an Amiga module.");
            _inputKey++;
            return;
        }

        _isImporting = true;
        try
        {
            using var content = new MemoryStream();
            await using var stream = e.File.OpenReadStream(MaxModuleSize);
            await stream.CopyToAsync(content);
            _moduleImport = await ModuleService.ImportAsync(e.File.Name, content.ToArray());
        }
        catch (Exception ex) when (ex is IOException or JSException)
        {
            _moduleImport = new ModuleImport(false, $"'{e.File.Name}' could not be read.");
            Console.WriteLine(ex.Message);
        }
        finally
        {
            _isImporting = false;
            _inputKey++;
        }
    }

    /// <summary />
    private async Task DeleteModuleAsync(string module)
    {
        var count = PatternService.Patterns.Count(p => p.Module == module);
        if (js.Invoke<bool>("confirm", $"Delete the {count} pattern(s) of the module '{module}', and its samples that no other pattern uses?"))
        {
            _moduleImport = null;
            await ModuleService.RemoveAsync(module);
        }
    }

    /// <summary />
    private async Task<IJSInProcessObjectReference> GetModuleAsync()
        => _module ??= await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Panels/TrackerPanel.razor.js");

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
                _ => $"Recording {GetSoundName(CurrentSampleId)}..."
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
        // The sound being recorded is the one under the cursor
        if (IsRunning) return;

        _cursorRow = (row + Pattern.RowCount) % Pattern.RowCount;
        _cursorColumn = Math.Clamp(column, 0, ColumnCount - 1);
        _scrollToCursor = true;
        _editError = null;
        _heldKeys.Clear();
    }

    /// <summary>
    /// Mouse wheel or finger. Stops at the first and last rows, unlike the arrow keys.
    /// </summary>
    [JSInvokable]
    public void MoveRows(int count)
    {
        MoveCursor(Math.Clamp(_cursorRow + count, 0, Pattern.RowCount - 1), _cursorColumn);
        StateHasChanged();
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
        await GetMidiModuleAsync();
        _dotNetRef ??= DotNetObjectReference.Create(this);

        _isEditing = !_isEditing;
        _heldKeys.Clear();
        ListenToNotes();
    }

    /// <summary>
    /// The notes are heard with the sound of the track
    /// </summary>
    private void ListenToNotes()
    {
        _listenedSampleId = CurrentSampleId;
        _midiModule?.InvokeVoid("setNoteListener", _isEditing ? _dotNetRef : null, _listenedSampleId);
    }

    /// <summary />
    private void SetTrackSample(string? sampleId)
        => _editError = EditorService.SetTrackSample(_cursorColumn, string.IsNullOrEmpty(sampleId) ? null : sampleId);

    /// <summary />
    private async Task SetSampleDelayAsync(int delay)
    {
        ConfigService.Config.SampleDelay = Math.Clamp(delay, -AppConfig.MaxSampleDelay, AppConfig.MaxSampleDelay);
        ConfigService.Save();
        (await GetMidiModuleAsync()).InvokeVoid("setSampleDelay", ConfigService.Config.SampleDelay);
    }

    /// <summary />
    private Task ToggleComputerKeysAsync()
    {
        ConfigService.Config.ComputerKeys = !ConfigService.Config.ComputerKeys;
        return SaveComputerKeysAsync();
    }

    /// <summary />
    private Task MoveComputerKeysAsync(int semitones)
    {
        ConfigService.Config.ComputerKeysStart += semitones;
        return SaveComputerKeysAsync();
    }

    /// <summary />
    private async Task SaveComputerKeysAsync()
    {
        ConfigService.Save();
        await GetMidiModuleAsync();
        UpdateComputerKeys();
    }

    /// <summary>
    /// The computer keyboard plays the notes as the on-screen piano does, only while the panel is open
    /// </summary>
    private void UpdateComputerKeys()
    {
        // The panel can be closed while the module is loading
        if (_isDisposed) return;

        int? firstKey = ConfigService.Config.ComputerKeys ? ConfigService.Config.ComputerKeysStart : null;
        _midiModule?.InvokeVoid("setComputerKeys", firstKey);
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
        _chordColumn = _heldKeys.Count == 0 ? _cursorColumn : GetNextColumn(_chordColumn);
        _heldKeys.Add(key);

        if (_chordColumn == Pattern.MaxColumns)
        {
            _editError = "There is no other track for this sound.";
        }
        else
        {
            var length = EditorService.GetNote(_cursorRow, _chordColumn)?.Length ?? 1;
            _editError = EditorService.SetNote(
                new PatternNote { Row = _cursorRow, Column = _chordColumn, Key = key, Velocity = velocity, Length = length },
                moveSameKey: true);
        }

        StateHasChanged();
    }

    /// <summary>
    /// Next track with the same sound, for the other notes of a chord. MaxColumns if there is none.
    /// </summary>
    private int GetNextColumn(int column)
    {
        do
        {
            column++;
        }
        while (column < Pattern.MaxColumns && GetSampleId(column) != CurrentSampleId);

        return Math.Min(column, Pattern.MaxColumns);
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
            (await GetMidiModuleAsync()).InvokeVoid("previewNote", note.Key, note.Velocity, CurrentSampleId);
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
        _isDisposed = true;
        ConfigService.Changed -= Refresh;
        Transport.Changed -= Refresh;
        SampleService.Changed -= Refresh;

        if (_isEditing)
        {
            _midiModule?.InvokeVoid("setNoteListener", null, null);
        }

        // After the listener: the keys still held are released
        _midiModule?.InvokeVoid("setComputerKeys", [null]);

        if (_pianoSampleId is not null)
        {
            _midiModule?.InvokeVoid("setPianoSample", [null]);
        }

        _module?.Dispose();
        _midiModule?.Dispose();
        _dotNetRef?.Dispose();
    }
}
