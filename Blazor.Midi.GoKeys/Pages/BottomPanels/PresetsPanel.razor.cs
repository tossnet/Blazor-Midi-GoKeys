using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

public partial class PresetsPanel : IDisposable
{
    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IToneService ToneService { get; set; } = default!;
    [Inject] private IToneListService ToneListService { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;

    /// <summary />
    [Parameter]
    public EventCallback<Tone> OnToneClickCallback { get; set; }

    private bool _scrollToCurrent = true;

    /// <summary />
    protected override void OnInitialized() => ConfigService.Changed += StateHasChanged;

    /// <summary />
    protected override void OnAfterRender(bool firstRender)
    {
        if (!_scrollToCurrent) return;

        _scrollToCurrent = false;

        if (ToneListService.CurrentIndex >= 0)
        {
            using var item = js.Invoke<IJSInProcessObjectReference>("document.querySelector", ".preset-tones .current");
            item.InvokeVoid("scrollIntoView", new { block = "nearest" });
        }
    }

    /// <summary>
    /// Position of the previous (-1) or next (+1) tone, skipping the unknown ones. Null at the end of the list.
    /// </summary>
    private int? FindTone(int step)
    {
        if (ToneListService.Selected is not ToneList list) return null;

        for (var i = ToneListService.CurrentIndex + step; i >= 0 && i < list.Tones.Count; i += step)
        {
            if (ToneService.GetToneByNum(list.Tones[i]) is not null) return i;
        }

        return null;
    }

    /// <summary />
    private async Task GoToAsync(int? index)
    {
        if (index is null || ToneListService.Selected is not ToneList list) return;

        var tone = ToneService.GetToneByNum(list.Tones[index.Value]);
        if (tone is null) return;

        ToneListService.CurrentIndex = index.Value;
        _scrollToCurrent = true;
        await OnToneClickCallback.InvokeAsync(tone);
    }

    /// <summary />
    private void OnListChanged(ChangeEventArgs e)
    {
        ToneListService.Select(e.Value?.ToString() ?? string.Empty);
    }

    /// <summary />
    private void CreateList() => AskName("Name of the new list:", string.Empty, ToneListService.Create);

    /// <summary />
    private void RenameList() => AskName("New name of the list:", ToneListService.Selected!.Name, ToneListService.Rename);

    /// <summary />
    private void DeleteList()
    {
        if (js.Invoke<bool>("confirm", $"Delete the list '{ToneListService.Selected!.Name}'?"))
        {
            ToneListService.Delete();
        }
    }

    /// <summary>
    /// Asks again until the name is accepted, or the user cancels.
    /// </summary>
    private void AskName(string message, string name, Func<string, string?> apply)
    {
        string? error = null;

        do
        {
            var answer = js.Invoke<string?>("prompt", error is null ? message : $"{error}\n{message}", name);
            if (answer is null) return;

            name = answer;
            error = apply(name);
        }
        while (error is not null);
    }

    /// <summary />
    public void Dispose() => ConfigService.Changed -= StateHasChanged;
}
