using Microsoft.AspNetCore.Components;

namespace Blazor.Midi.GoKeys.Components;

public partial class GKLCD : GKComponentBase
{
    /// <summary />
    [Parameter]
    public string? TextStates { get; set; }

    /// <summary />
    [Parameter]
    public string? MainContent { get; set; }

    /// <summary>
    /// Indexes of the active menus (0: TONES, 1: TRACKER, 2: PRESETS, 3: SETTING)
    /// </summary>
    [Parameter]
    public IReadOnlyList<int> ActiveMenuIndexes { get; set; } = [];

    private string? GetClassDisabled()
    {
        if (Disabled)
        {
            return "lcd-off";
        }

        return null;
    }

    private string? GetActiveClass(int menuIndex)
    {
        return ActiveMenuIndexes.Contains(menuIndex) ? "active" : null;
    }
}
