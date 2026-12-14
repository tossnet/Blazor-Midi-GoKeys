using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Services;

public sealed class PatternTransportService : IPatternTransportService, IDisposable
{
    private readonly IJSInProcessRuntime _js;
    private readonly IAppConfigService _configService;
    private readonly IPatternService _patternService;
    private readonly IPatternEditorService _editorService;
    private readonly IToneService _toneService;
    private readonly DotNetObjectReference<PatternTransportService> _dotNetRef;

    private IJSInProcessObjectReference? _jsModule;
    private Pattern? _pattern;
    private List<Pattern> _songPatterns = [];
    private Tone? _songTone;
    private string? _recordedToneNum;
    private string? _recordedSampleId;
    private List<int> _recordedColumns = [];
    private List<PatternNote> _otherNotes = [];
    private List<PatternNote> _recordedNotes = [];
    private bool _isLooping = true;

    public PatternTransportService(IJSInProcessRuntime js, IAppConfigService configService, IPatternService patternService, IPatternEditorService editorService, IToneService toneService)
    {
        _js = js;
        _configService = configService;
        _patternService = patternService;
        _editorService = editorService;
        _toneService = toneService;
        _dotNetRef = DotNetObjectReference.Create(this);
        _configService.Changed += OnConfigChanged;
    }

    public TransportState State { get; private set; }

    public int? Row { get; private set; }

    public int? SongIndex { get; private set; }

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
        => State == TransportState.Recording ? [.. _otherNotes, .. _recordedNotes] : _patternService.Selected?.Notes ?? [];

    public event Action? Changed;

    public event Action<Tone>? ToneChanged;

    public async Task<bool> PlayAsync()
    {
        if (State != TransportState.Stopped || _patternService.Selected is not Pattern pattern) return true;

        return await StartAsync(TransportState.Playing, pattern,
            module => module.InvokeAsync<bool>("startPlayback", _dotNetRef, new[] { GetPlayedPattern(pattern, pattern.Notes) }, new[] { 0 }, 0, IsLooping));
    }

    public async Task<bool> PlaySongAsync(Song song, int startIndex)
    {
        if (State != TransportState.Stopped || song.Patterns.Count == 0) return true;

        // Each pattern is only sent once, whatever the length of the song
        var patternsByName = _patternService.Patterns.ToDictionary(p => p.Name, StringComparer.OrdinalIgnoreCase);
        _songPatterns = [.. song.Patterns.Select(name => patternsByName[name])];
        _songTone = null;

        var patterns = _songPatterns.Distinct().ToList();
        var order = _songPatterns.Select(p => patterns.IndexOf(p)).ToArray();
        var playedPatterns = patterns.Select(p => GetPlayedPattern(p, p.Notes, GetTone(p))).ToArray();

        _patternService.Follow(_songPatterns[startIndex]);
        SongIndex = startIndex;

        var isStarted = await StartAsync(TransportState.Playing, _songPatterns[startIndex],
            module => module.InvokeAsync<bool>("startPlayback", _dotNetRef, playedPatterns, order, startIndex, IsLooping));

        if (isStarted)
        {
            NotifyTone();
        }
        else
        {
            SongIndex = null;
            Changed?.Invoke();
        }

        return isStarted;
    }

    private Tone? GetTone(Pattern pattern) => pattern.ToneNum is string num ? _toneService.GetToneByNum(num) : null;

    /// <summary>
    /// The module sends the tone to the keyboard itself, at the right time
    /// </summary>
    private void NotifyTone()
    {
        if (GetTone(_pattern!) is Tone tone && tone != _songTone)
        {
            _songTone = tone;
            ToneChanged?.Invoke(tone);
        }
    }

    public async Task<bool> RecordAsync(Tone? tone, string? sampleId)
    {
        if (State != TransportState.Stopped) return true;

        var pattern = _patternService.GetOrCreate();
        _recordedNotes = [];
        _recordedToneNum = tone?.Num;
        _recordedSampleId = sampleId;
        _recordedColumns = pattern.GetColumnsFor(sampleId);
        _otherNotes = [.. pattern.Notes.Where(n => pattern.GetSampleId(n.Column) != sampleId)];

        return await StartAsync(TransportState.Recording, pattern,
            module => module.InvokeAsync<bool>("startRecording", _dotNetRef, GetPlayedPattern(pattern, _otherNotes), sampleId));
    }

    /// <summary>
    /// Pattern for Home.razor.ts, which does not know the tracks
    /// </summary>
    /// <param name="tone">Null to keep the current one</param>
    private static PlayedPattern GetPlayedPattern(Pattern pattern, List<PatternNote> notes, Tone? tone = null)
        => new(
            [.. notes
                .Where(n => n.Row < pattern.PlayedRows)
                .Select(n => new PlayedNote(n.Row, n.Key, n.Velocity, n.Length, pattern.GetSampleId(n.Column)))],
            pattern.Bpm,
            pattern.PlayedRows,
            tone is null ? null : new PlayedTone(tone.MSB, tone.LSB, tone.PC));

    private record PlayedPattern(List<PlayedNote> Notes, int Bpm, int RowCount, PlayedTone? Tone);

    private record PlayedTone(int Msb, int Lsb, int Pc);

    private record PlayedNote(int Row, int Key, int Velocity, int Length, string? SampleId);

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
            _jsModule.InvokeVoid("setSampleDelay", _configService.Config.SampleDelay);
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

    /// <summary>
    /// The song goes on to another pattern. Followed by OnRow
    /// </summary>
    [JSInvokable]
    public void OnPatternStarted(int index)
    {
        if (SongIndex is null) return;

        SongIndex = index;
        _pattern = _songPatterns[index];
        _patternService.Follow(_pattern);
        NotifyTone();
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

        var index = _recordedNotes.Count(n => n.Row == note.Row);
        if (index == _recordedColumns.Count) return;

        _recordedNotes.Add(note with { Column = _recordedColumns[index] });
        Changed?.Invoke();
    }

    /// <summary />
    [JSInvokable]
    public void OnStopped()
    {
        var wasRecording = State == TransportState.Recording;
        State = TransportState.Stopped;
        Row = null;
        SongIndex = null;

        if (wasRecording && _recordedNotes.Count > 0)
        {
            _editorService.ReplaceNotes(_pattern!, _recordedSampleId, _recordedNotes, _recordedToneNum);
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
