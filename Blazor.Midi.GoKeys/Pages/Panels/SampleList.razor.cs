using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

/// <summary>
/// The audio of the samples is in SampleList.razor.ts.
/// </summary>
public partial class SampleList : IDisposable
{
    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private ISampleService SampleService { get; set; } = default!;

    /// <summary />
    protected override void OnInitialized() => SampleService.Changed += StateHasChanged;

    /// <summary />
    private Task TransposeAsync(Sample sample, int semitones)
        => SampleService.UpdateAsync(sample with { RootKey = sample.RootKey + semitones });

    /// <summary>
    /// Ignored if the end is not after the start: the slider goes back to its place
    /// </summary>
    private Task SetLoopAsync(Sample sample, int start, int end)
        => end > start ? SampleService.UpdateAsync(sample with { LoopStart = start, LoopEnd = end }) : Task.CompletedTask;

    /// <summary />
    private async Task RenameAsync(Sample sample)
    {
        string? newName = null;
        js.AskName("New name of the sample:", sample.Name, name =>
        {
            var error = SampleService.CheckName(name, sample);
            newName = error is null ? name.Trim() : null;
            return error;
        });

        if (newName is not null)
        {
            await SampleService.UpdateAsync(sample with { Name = newName });
        }
    }

    /// <summary />
    private async Task DeleteAsync(Sample sample)
    {
        if (js.Invoke<bool>("confirm", $"Delete the sample '{sample.Name}'? The tracks using it will be silent."))
        {
            await SampleService.DeleteAsync(sample);
        }
    }

    /// <summary />
    public void Dispose() => SampleService.Changed -= StateHasChanged;
}
