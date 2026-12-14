using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

/// <summary>
/// Chains the patterns into a song. The tracker shows the pattern being played.
/// </summary>
public partial class SongPanel : IDisposable
{
    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private IPatternService PatternService { get; set; } = default!;
    [Inject] private ISongService SongService { get; set; } = default!;
    [Inject] private IPatternTransportService Transport { get; set; } = default!;

    private IJSInProcessObjectReference? _module;
    private ElementReference _content;
    private bool _isStartRefused;
    private bool _isDisposed;
    private (TransportState State, int? SongIndex) _rendered;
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
        var current = (Transport.State, Transport.SongIndex);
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
        SongService.Select(e.Value?.ToString() ?? string.Empty);
    }

    /// <summary />
    private void CreateSong() => js.AskName("Name of the new song:", string.Empty, SongService.Create);

    /// <summary />
    private void RenameSong() => js.AskName("New name of the song:", SongService.Selected!.Name, SongService.Rename);

    /// <summary />
    private void DeleteSong()
    {
        if (js.Invoke<bool>("confirm", $"Delete the song '{SongService.Selected!.Name}'? Its patterns are kept."))
        {
            SongService.Delete();
        }
    }

    /// <summary />
    public void Dispose()
    {
        _isDisposed = true;
        ConfigService.Changed -= StateHasChanged;
        Transport.Changed -= OnTransportChanged;
        _module?.Dispose();
    }
}
