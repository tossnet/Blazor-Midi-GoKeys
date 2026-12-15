using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

/// <summary>
/// Chains the patterns into a song. The tracker shows the pattern being played.
/// </summary>
public partial class SongPanel : IDisposable
{
    private const string ModuleInputId = "module-file";
    private const long MaxModuleSize = 8 * 1024 * 1024;

    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private IToneService ToneService { get; set; } = default!;
    [Inject] private ISampleService SampleService { get; set; } = default!;
    [Inject] private IPatternService PatternService { get; set; } = default!;
    [Inject] private ISongService SongService { get; set; } = default!;
    [Inject] private IModuleService ModuleService { get; set; } = default!;
    [Inject] private ISongFileService SongFileService { get; set; } = default!;
    [Inject] private IPatternTransportService Transport { get; set; } = default!;

    private IJSInProcessObjectReference? _module;
    private ElementReference _content;
    private bool _isStartRefused;
    private int _inputKey;
    private bool _isImporting;
    private bool _isExportingWav;
    private ModuleImport? _moduleImport;
    private bool _isDisposed;
    private (TransportState State, int? SongIndex, bool IsRecordingSongAudio) _rendered;
    private int? _scrolledIndex;

    private bool IsRunning => Transport.State != TransportState.Stopped;

    /// <summary>
    /// Pattern being played, or the one to start from
    /// </summary>
    private int CurrentIndex => Transport.SongIndex ?? SongService.StartIndex;

    /// <summary />
    protected override void OnInitialized()
    {
        ConfigService.Changed += StateHasChanged;
        Transport.Changed += OnTransportChanged;
        Transport.SongAudioRecorded += OnSongAudioRecorded;
    }

    /// <summary />
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (firstRender)
        {
            var module = await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/BottomPanels/SongPanel.razor.js");
            if (_isDisposed)
            {
                module.Dispose();
                return;
            }

            _module = module;
        }

        if (_module is not null && _scrolledIndex != CurrentIndex)
        {
            _scrolledIndex = CurrentIndex;
            _module.InvokeVoid("scrollToCurrent", _content);
        }
    }

    /// <summary>
    /// Also raised on each row, which changes nothing here
    /// </summary>
    private void OnTransportChanged()
    {
        var current = (Transport.State, Transport.SongIndex, Transport.IsRecordingSongAudio);
        if (current == _rendered) return;

        _rendered = current;
        StateHasChanged();
    }

    /// <summary />
    private async Task PlayOrStopAsync()
    {
        if (IsRunning)
        {
            Transport.Stop();
        }
        else if (SongService.Selected is Song song)
        {
            _isStartRefused = !await Transport.PlaySongAsync(song, SongService.StartIndex);
        }
    }

    /// <summary />
    private void GoTo(int index)
    {
        SongService.StartIndex = index;
        PatternService.Select(SongService.Selected!.Patterns[index]);
    }

    /// <summary />
    private void AddPattern()
    {
        _isStartRefused = false;
        SongService.AddPattern(PatternService.Selected!.Name);
    }

    /// <summary />
    private void OnSongChanged(ChangeEventArgs e)
    {
        _isStartRefused = false;
        _moduleImport = null;
        SongService.Select(e.Value?.ToString() ?? string.Empty);
    }

    /// <summary />
    private void CreateSong() => js.AskName("Name of the new song:", string.Empty, SongService.Create);

    /// <summary />
    private void RenameSong() => js.AskName("New name of the song:", SongService.Selected!.Name, SongService.Rename);

    /// <summary>
    /// A second question for the patterns: the dialogs of the browser only have OK and Cancel
    /// </summary>
    private async Task DeleteSongAsync()
    {
        var song = SongService.Selected!;
        if (!js.Invoke<bool>("confirm", $"Delete the song '{song.Name}'?")) return;

        _isStartRefused = false;
        _moduleImport = null;

        if (song.Module is string module)
        {
            var count = PatternService.Patterns.Count(p => p.Module == module);
            if (count > 0 && js.Invoke<bool>("confirm", $"Also delete the {count} pattern(s) of the module '{module}', and its samples that no other pattern uses? Cancel keeps them."))
            {
                await ModuleService.RemoveAsync(module);
                return;
            }
        }
        else if (SongService.OwnPatterns.Count is var count and > 0
            && js.Invoke<bool>("confirm", $"Also delete its {count} pattern(s)? The patterns that your other songs use are kept. Cancel keeps them all."))
        {
            SongService.Delete(withPatterns: true);
            return;
        }

        SongService.Delete(withPatterns: false);
    }

    /// <summary />
    private async Task ExportSongAsync()
    {
        _moduleImport = null;
        try
        {
            await SongFileService.ExportAsync(SongService.Selected!);
        }
        catch (JSException ex)
        {
            _moduleImport = new ModuleImport(false, "The song file could not be created.");
            Console.WriteLine(ex.Message);
        }
    }

    /// <summary />
    private void ExportMidi()
    {
        if (_module is null || SongService.Selected is not Song song) return;

        var patternsByName = PatternService.Patterns.ToDictionary(p => p.Name, StringComparer.OrdinalIgnoreCase);
        var file = MidiFileWriter.Write(song.Name, [.. song.Patterns.Select(name => patternsByName[name])],
            pattern => pattern.ToneNum is string num ? ToneService.GetToneByNum(num) : null,
            sampleId => sampleId is null ? "GO:KEYS" : SampleService.Find(sampleId)?.Name ?? "Missing sample");

        _module.InvokeVoid("downloadMidi", $"{song.Name}.mid", file);
    }

    /// <summary>
    /// The computer only makes the sound of the samples: the GO:KEYS must be recorded, in real time
    /// </summary>
    private async Task ExportWavAsync()
    {
        if (SongService.Selected is not Song song) return;

        _isStartRefused = false;
        _moduleImport = null;

        if (!Transport.HasKeyboardNotes(song))
        {
            _isExportingWav = true;
            try
            {
                await Transport.ExportSongWavAsync(song);
            }
            catch (JSException ex)
            {
                _moduleImport = new ModuleImport(false, "The audio file could not be made.");
                Console.WriteLine(ex.Message);
            }
            finally
            {
                _isExportingWav = false;
            }
            return;
        }

        if (!js.Invoke<bool>("confirm", "The GO:KEYS plays in this song: it will be played once from the start, while the sound of the keyboard is recorded from its audio input (USB, chosen in the audio panel). Continue?")) return;

        if (await Transport.RecordSongAudioAsync(song) is string error)
        {
            _moduleImport = new ModuleImport(false, error);
        }
    }

    /// <summary />
    private void OnSongAudioRecorded(string? error)
    {
        _moduleImport = error is null ? new ModuleImport(true, "The audio file of the song is downloaded.") : new ModuleImport(false, error);
        StateHasChanged();
    }

    /// <summary />
    private void OpenFilePicker() => _module?.InvokeVoid("openFilePicker", ModuleInputId);

    /// <summary />
    private async Task ImportAsync(InputFileChangeEventArgs e)
    {
        _isStartRefused = false;
        _moduleImport = null;
        _isImporting = true;
        try
        {
            // Read by the JS module: the audio of the samples does not come to C#. Not limited in size, as the samples
            var songFile = await SampleService.ReadSongFileAsync(ModuleInputId);
            if (songFile.IsSongFile)
            {
                _moduleImport = await SongFileService.ImportAsync(e.File.Name, songFile.Json);
                return;
            }

            if (e.File.Size > MaxModuleSize)
            {
                _moduleImport = new ModuleImport(false, $"'{e.File.Name}' is too big to be an Amiga module.");
                return;
            }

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
    public void Dispose()
    {
        _isDisposed = true;
        ConfigService.Changed -= StateHasChanged;
        Transport.Changed -= OnTransportChanged;
        Transport.SongAudioRecorded -= OnSongAudioRecorded;
        _module?.Dispose();
    }
}
