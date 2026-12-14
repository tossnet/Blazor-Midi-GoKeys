using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

/// <summary>
/// On-screen piano, with the 61 keys of the GO:KEYS.
/// </summary>
public partial class KeyboardPanel
{
    private const int FirstKey = 36;
    private const int LastKey = 96;

    [Inject] private IJSInProcessRuntime js { get; set; } = default!;

    private ElementReference _keys;
    private ElementReference _scrollBar;

    /// <summary />
    private static bool IsBlack(int key) => (key % 12) is 1 or 3 or 6 or 8 or 10;

    /// <summary />
    protected override async Task OnAfterRenderAsync(bool firstRender)
    {
        if (!firstRender) return;

        using var module = await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/BottomPanels/KeyboardPanel.razor.js");
        module.InvokeVoid("initKeyboard", _keys, _scrollBar);
    }
}
