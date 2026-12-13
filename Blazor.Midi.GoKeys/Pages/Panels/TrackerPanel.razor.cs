using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

public partial class TrackerPanel : IDisposable
{
    private const string EmptyCell = "--- ---";

    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private IToneService ToneService { get; set; } = default!;
    [Inject] private IPatternService PatternService { get; set; } = default!;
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

    private int _bpmKey;
    private int? _scrolledRow;
    private bool _isStartRefused;

    /// <summary />
    protected override void OnInitialized()
    {
        ConfigService.Changed += StateHasChanged;
        Transport.Changed += StateHasChanged;
    }

    /// <summary />
    protected override void OnAfterRender(bool firstRender)
    {
        if (Transport.Row == _scrolledRow) return;

        _scrolledRow = Transport.Row;

        if (_scrolledRow >= 0)
        {
            using var item = js.Invoke<IJSInProcessObjectReference>("document.querySelector", ".channel-list .current");
            item.InvokeVoid("scrollIntoView", new { block = "nearest" });
        }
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
    private void OnBpmChanged(ChangeEventArgs e)
    {
        _bpmKey++;

        if (int.TryParse(e.Value?.ToString(), out var bpm))
        {
            PatternService.SetBpm(bpm);
        }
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
    /// One line per row, with as many columns as the biggest chord
    /// </summary>
    private IEnumerable<(int Row, string Text)> GetLines()
    {
        var notes = Transport.Notes.ToLookup(n => n.Row);
        var columns = notes.Select(g => g.Count()).Append(1).Max();

        for (var row = 0; row < Pattern.RowCount; row++)
        {
            var cells = notes[row]
                .OrderBy(n => n.Key)
                .Select(FormatNote)
                .Concat(Enumerable.Repeat(EmptyCell, columns))
                .Take(columns);

            yield return (row, $"{row:00} | {string.Join(" | ", cells)}");
        }
    }

    /// <summary />
    private string? GetRowClass(int row)
        => row == Transport.Row ? "current"
         : row % Pattern.RowsPerBeat == 0 ? "beat"
         : null;

    /// <summary />
    private string FormatNote(PatternNote note) => $"{GetNoteName(note.Key)} {GetVelocity(note.Velocity)}";

    /// <summary />
    public string GetNoteName(int key)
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

    /// <summary />
    public string GetVelocity(int velocity)
    {
        // C is the code from ProTracker for volume note ^^
        return $"C{velocity:X2}";
    }

    /// <summary />
    public void Dispose()
    {
        ConfigService.Changed -= StateHasChanged;
        Transport.Changed -= StateHasChanged;
    }
}
