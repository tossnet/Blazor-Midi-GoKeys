using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Services;

public sealed class PatternTransportService : IPatternTransportService, IDisposable
{
    private readonly IJSInProcessRuntime _js;
    private readonly IAppConfigService _configService;
    private readonly IPatternService _patternService;
    private readonly IPatternEditorService _editorService;
    private readonly DotNetObjectReference<PatternTransportService> _dotNetRef;

    private IJSInProcessObjectReference? _jsModule;
    private Pattern? _pattern;
    private string? _recordedToneNum;
    private List<PatternNote> _recordedNotes = [];
    private bool _isLooping = true;

    public PatternTransportService(IJSInProcessRuntime js, IAppConfigService configService, IPatternService patternService, IPatternEditorService editorService)
    {
        _js = js;
        _configService = configService;
        _patternService = patternService;
        _editorService = editorService;
        _dotNetRef = DotNetObjectReference.Create(this);
        _configService.Changed += OnConfigChanged;
    }

    public TransportState State { get; private set; }

    public int? Row { get; private set; }

    public bool IsLooping
    {
        get => _isLooping;
        set
        {
            _isLooping = value;
            _jsModule?.InvokeVoid("setLoop", value);
        }
    }

    public IReadOnlyList<PatternNote> Notes
        => State == TransportState.Recording ? _recordedNotes : _patternService.Selected?.Notes ?? [];

    public event Action? Changed;

    public async Task<bool> PlayAsync()
    {
        if (State != TransportState.Stopped || _patternService.Selected is not Pattern pattern) return true;

        return await StartAsync(TransportState.Playing, pattern,
            module => ValueTask.FromResult(module.Invoke<bool>("startPlayback", _dotNetRef, pattern.Notes, pattern.Bpm, IsLooping)));
    }

    public async Task<bool> RecordAsync(Tone? tone)
    {
        if (State != TransportState.Stopped) return true;

        var pattern = _patternService.GetOrCreate();
        _recordedNotes = [];
        _recordedToneNum = tone?.Num;

        return await StartAsync(TransportState.Recording, pattern,
            module => module.InvokeAsync<bool>("startRecording", _dotNetRef, pattern.Bpm));
    }

    public void Stop() => _jsModule?.InvokeVoid("stopTransport");

    private async Task<bool> StartAsync(TransportState state, Pattern pattern, Func<IJSInProcessObjectReference, ValueTask<bool>> start)
    {
        // Set first: the module calls back as soon as it is started
        _pattern = pattern;
        State = state;

        var isStarted = false;
        try
        {
            // Same URL as in Home: it is the same module instance, with the connected keyboard
            _jsModule ??= await _js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Home.razor.js");
            isStarted = await start(_jsModule);
        }
        finally
        {
            if (!isStarted)
            {
                State = TransportState.Stopped;
            }
        }

        Changed?.Invoke();
        return isStarted;
    }

    /// <summary />
    [JSInvokable]
    public void OnRow(int row)
    {
        Row = row;
        Changed?.Invoke();
    }

    /// <summary />
    [JSInvokable]
    public void OnNoteRecorded(PatternNote note)
    {
        // Two quick strokes of a key can fall on the same row
        if (_recordedNotes.Any(n => n.Row == note.Row && n.Key == note.Key)) return;

        var column = _recordedNotes.Count(n => n.Row == note.Row);
        if (column == Pattern.MaxColumns) return;

        _recordedNotes.Add(note with { Column = column });
        Changed?.Invoke();
    }

    /// <summary />
    [JSInvokable]
    public void OnStopped()
    {
        var wasRecording = State == TransportState.Recording;
        State = TransportState.Stopped;
        Row = null;

        if (wasRecording && _recordedNotes.Count > 0)
        {
            _editorService.ReplaceNotes(_pattern!, Pattern.AssignColumns(_recordedNotes), _recordedToneNum);
        }

        Changed?.Invoke();
    }

    /// <summary>
    /// Another pattern is selected, or the pattern is deleted
    /// </summary>
    private void OnConfigChanged()
    {
        if (State != TransportState.Stopped && !ReferenceEquals(_pattern, _patternService.Selected))
        {
            Stop();
        }
    }

    public void Dispose()
    {
        _configService.Changed -= OnConfigChanged;
        Stop();
        _dotNetRef.Dispose();
        _jsModule?.Dispose();
    }
}
