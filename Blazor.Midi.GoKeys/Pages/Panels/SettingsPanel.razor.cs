using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

public partial class SettingsPanel : IDisposable
{
    private const string InputId = "config-file";
    private const long MaxFileSize = 5 * 1024 * 1024;
    private const string DefaultTheme = "blue";

    // The colors are in app.css
    private static readonly (string Id, string Name)[] Themes =
    [
        (DefaultTheme, "Blue"),
        ("cyan", "Cyan"),
        ("black", "Black"),
        ("red", "Red"),
        ("white", "White")
    ];

    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;

    private IJSInProcessObjectReference? _jsModule;
    private int _inputKey;
    private string? _error;
    private string? _message;

    /// <summary />
    protected override async Task OnInitializedAsync()
    {
        ConfigService.Changed += StateHasChanged;
        _jsModule = await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Panels/SettingsPanel.razor.js");
    }

    /// <summary>
    /// A configuration file can contain no theme, or an unknown one
    /// </summary>
    private string CurrentTheme
        => Themes.Any(t => t.Id == ConfigService.Config.Theme) ? ConfigService.Config.Theme! : DefaultTheme;

    /// <summary />
    private void SelectTheme(string id)
    {
        ConfigService.Config.Theme = id;
        ConfigService.Save();
        ApplyTheme();
    }

    /// <summary>
    /// When the app starts, this is done by index.html
    /// </summary>
    private void ApplyTheme()
    {
        js.InvokeVoid("document.documentElement.setAttribute", "data-theme", CurrentTheme);
    }

    /// <summary />
    private void Download()
    {
        _jsModule?.InvokeVoid("downloadJson", $"gokeys-config-{DateTime.Now:yyyy-MM-dd}.json", ConfigService.Export());
    }

    /// <summary />
    private void OpenFilePicker()
    {
        _jsModule?.InvokeVoid("openFilePicker", InputId);
    }

    /// <summary />
    private async Task OnFileSelectedAsync(InputFileChangeEventArgs e)
    {
        _error = _message = null;

        try
        {
            if (e.File.Size > MaxFileSize)
            {
                _error = "The file is too big to be a configuration file.";
                return;
            }

            using var reader = new StreamReader(e.File.OpenReadStream(MaxFileSize));
            var json = await reader.ReadToEndAsync();

            if (!ConfigService.TryParse(json, out var config, out var error))
            {
                _error = $"'{e.File.Name}' was not loaded: {error}";
                return;
            }

            var question = $"Replace your color, your {ConfigService.Config.ToneLists.Count} list(s), your {ConfigService.Config.Patterns.Count} pattern(s) and your {ConfigService.Config.Songs.Count} song(s) "
                + $"with the color, the {config.ToneLists.Count} list(s), the {config.Patterns.Count} pattern(s) and the {config.Songs.Count} song(s) of '{e.File.Name}'?";
            if (js.Invoke<bool>("confirm", question))
            {
                ConfigService.Replace(config);
                ApplyTheme();
                _message = $"'{e.File.Name}' is loaded.";
            }
        }
        catch (Exception ex) when (ex is IOException or JSException)
        {
            _error = $"'{e.File.Name}' could not be read.";
            Console.WriteLine(ex.Message);
        }
        finally
        {
            _inputKey++;
        }
    }

    /// <summary />
    public void Dispose()
    {
        ConfigService.Changed -= StateHasChanged;
        _jsModule?.Dispose();
    }
}
