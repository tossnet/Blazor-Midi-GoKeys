using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

/// <summary>
/// Records the sound of the keyboard. The audio is entirely handled by AudioPanel.razor.ts.
/// </summary>
public partial class AudioPanel : IDisposable
{
    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private ISampleService SampleService { get; set; } = default!;

    private IJSInProcessObjectReference? _jsModule;
    private DotNetObjectReference<AudioPanel>? _dotNetRef;
    private ElementReference _panel;
    private AudioState _state = new();
    private bool _isDisposed;
    private string? _sampleMessage;

    /// <summary />
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (!firstRender) return;

        _jsModule = await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Panels/AudioPanel.razor.js");

        if (_isDisposed)
        {
            _jsModule.Dispose();
            return;
        }

        _dotNetRef = DotNetObjectReference.Create(this);
        _jsModule.InvokeVoid("attach", _panel, _dotNetRef);
        await OpenInputAsync(ConfigService.Config.AudioInputId);
    }

    /// <summary>
    /// The browser asks for the permission the first time
    /// </summary>
    private async Task OpenInputAsync(string? inputId)
    {
        if (_jsModule is not null)
        {
            await _jsModule.InvokeVoidAsync("openInput", inputId);
        }
    }

    /// <summary />
    private async Task OnInputChangedAsync(ChangeEventArgs e)
    {
        ConfigService.Config.AudioInputId = e.Value?.ToString();
        ConfigService.Save();
        await OpenInputAsync(ConfigService.Config.AudioInputId);
    }

    /// <summary />
    private void Record()
    {
        if (_state.HasTake && !_state.IsDownloaded
            && !js.Invoke<bool>("confirm", "Replace the current recording? It was not downloaded."))
        {
            return;
        }

        _sampleMessage = null;
        _jsModule?.InvokeVoid("startRecording");
    }

    /// <summary />
    private async Task PlayOrStop()
    {
        if (_jsModule is null) return;

        if (_state.IsRecording)
        {
            await _jsModule.InvokeVoidAsync("stopRecording");
        }
        else
        {
            _jsModule.InvokeVoid(_state.IsPlaying ? "stopPlaying" : "startPlaying");
        }
    }

    /// <summary />
    private void Download() => _jsModule?.InvokeVoid("downloadTake", $"gokeys-{DateTime.Now:yyyy-MM-dd-HHmmss}.wav");

    /// <summary />
    private async Task CreateSampleAsync()
    {
        string? newName = null;
        js.AskName("Name of the sample:", string.Empty, name =>
        {
            var error = SampleService.CheckName(name);
            newName = error is null ? name.Trim() : null;
            return error;
        });

        if (newName is null || _jsModule is null) return;

        var creation = await _jsModule.InvokeAsync<SampleCreation>("createSampleFromTake", newName);
        _sampleMessage = creation.Error
            ?? (creation.IsCut ? "The sample only keeps the first 30 seconds of the recording." : null);

        if (creation.Sample is Sample sample)
        {
            SampleService.Add(sample);
        }
    }

    /// <summary />
    [JSInvokable]
    public void OnStateChanged(AudioState state)
    {
        _state = state;
        StateHasChanged();
    }

    /// <summary />
    public void Dispose()
    {
        _isDisposed = true;
        _jsModule?.InvokeVoid("detach");
        _jsModule?.Dispose();
        _dotNetRef?.Dispose();
    }

    /// <summary>
    /// Sent by AudioPanel.razor.ts each time something changes
    /// </summary>
    public record AudioState
    {
        public bool IsOpen { get; init; }
        public bool IsRecording { get; init; }
        public bool IsPlaying { get; init; }
        public bool HasTake { get; init; }
        public bool IsDownloaded { get; init; }
        public string? InputId { get; init; }
        public List<AudioInput> Inputs { get; init; } = [];
        public string? Error { get; init; }
    }

    public record AudioInput(string Id, string Name);
}
