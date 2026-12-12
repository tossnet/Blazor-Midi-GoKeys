using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Pages;

public partial class Home : IDisposable 
{
    [Inject] private IJSInProcessRuntime js { get; set; } = default!;
    [Inject] private IToneService ToneService { get; set; } = default!;
    [Inject] private IAppConfigService ConfigService { get; set; } = default!;
    [Inject] private IToneListService ToneListService { get; set; } = default!;
    [Inject] private IJSRuntime JSRuntime { get; set; } = default!;

    private IJSInProcessObjectReference? JsModule { get; set; } = default!;

    private bool _isConnected = false;
    private bool _isDemo = false;
    private string? _connectionStatus = "Disconnect";
    private string? _mainContent = @"V-001 Electro Pop<br /><br /><span class='lcd-tall'>Concert Piano</span><br /><span class='lcd-small'>PR--- No style</span>";
    private DotNetObjectReference<Home>? _dotNetRef;
    private List<string> _categories = new();
    private List<Tone> _selectedTones = new();
    public List<Note> _rawMidiKeys = new();
    private Tone? _selectedtone;
    private ComponentMetadata? _selectedComponent;
    private ComponentMetadata? _selectedBottomComponent;
    private Note? _midiNote;

    /// <summary />
    private Dictionary<string, ComponentMetadata> Components => new()
    {
        [nameof(TonesPanel)] = new ComponentMetadata()
        {
            Type = typeof(TonesPanel),
            Parameters = {
                        [nameof(TonesPanel.Categories)] = _categories,
                        [nameof(TonesPanel.OnToneClickCallback)] = EventCallback.Factory.Create<Tone>(this, OnToneClick),
                        [nameof(TonesPanel.OnToneAddCallback)] = EventCallback.Factory.Create<Tone>(this, OnToneAdd)
                     }
        },
        [nameof(TrackerPanel)] = new ComponentMetadata()
        {
            Type = typeof(TrackerPanel),
            Parameters = {
                        [nameof(TrackerPanel.MidiNote)] = _midiNote!, // null until a first note is received
                        [nameof(TrackerPanel.RawMidiKeys)] = _rawMidiKeys,
                        [nameof(TrackerPanel.PlayCallback)] = EventCallback.Factory.Create<List<Note>>(this, OnClickPlay)
                     }
        },
        [nameof(SettingsPanel)] = new ComponentMetadata()
        {
            Type = typeof(SettingsPanel),
        }
    };

    private Dictionary<string, ComponentMetadata> BottomComponents => new()
    {
        [nameof(KeyboardPanel)] = new ComponentMetadata()
        {
            Type = typeof(KeyboardPanel),
        },
        [nameof(PresetsPanel)] = new ComponentMetadata()
        {
            Type = typeof(PresetsPanel),
            Parameters = {
                        [nameof(PresetsPanel.OnToneClickCallback)] = EventCallback.Factory.Create<Tone>(this, OnListToneClick)
                     }
        }
    };

    protected override async Task OnInitializedAsync()
    {
        ConfigService.Load();

        // Dont forget that the 'Web MIDI API' is asynchronous
        JsModule ??= await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Home.razor.js");

        if (JsModule is null)
        {
            Console.WriteLine("JS module could not be loaded.");
            return;
        }

        // Register the callback
        _dotNetRef = DotNetObjectReference.Create(this);
        JsModule.InvokeVoid("setOnStateChangeCallback", _dotNetRef);

        await ToneService.InitializeAsync();
        _categories = ToneService.GetCategories();

        js.InvokeVoid("gkClick_init");

        _selectedBottomComponent = BottomComponents[nameof(KeyboardPanel)];
    }

    /// <summary />
    private async Task PowerClick()
    {
        if (_isConnected)
        {
            await DisconnectAsync();
        }
        else
        {
            await ConnectAsync();
        }
    }

    /// <summary>
    /// Demo mode: use the app with a simulated keyboard.
    /// </summary>
    private async Task DemoClick()
    {
        var startDemo = !_isDemo;

        // Even when not connected: a failed connection leaves the MIDI access open
        await DisconnectAsync();

        if (!startDemo || _isConnected)
        {
            return;
        }

        _isDemo = _isConnected = await JsModule!.InvokeAsync<bool>("connectSimulatedMIDI");
        _connectionStatus = "DEMO (no keyboard)";
    }

    /// <summary />
    private async Task ConnectAsync()
    {
        _isConnected = await JsModule!.InvokeAsync<bool>("connectMIDI");
        _connectionStatus = _isConnected ? "Connected" : "Disconnect";
    }

    /// <summary />
    private async Task DisconnectAsync()
    {
        _isConnected = await JsModule!.InvokeAsync<bool>("disconnectMIDI");
        _isDemo = false;
        _connectionStatus = _isConnected ? "Connected" : "Disconnect";
    }

    /// <summary />
    [JSInvokable]
    public void OnMidiStateChanged(string state, string portName)
    {
        // Late event from the real keyboard
        if (_isDemo) return;

        _connectionStatus = $"{portName}: {state}";
        _isConnected = state == "connected";
        InvokeAsync(StateHasChanged);
    }

    /// <summary />
    [JSInvokable]
    public void OnMidiKeyPress(int key, int velocity)
    {
        _midiNote= new Note
        {
            Key = key,
            Velocity = velocity
        };

        //TODO test => if (_selectedComponent?.Type == typeof(TrackerPanel))
        if (_selectedComponent?.Type.Name == nameof(TrackerPanel))
        {
            _selectedComponent.Parameters[nameof(TrackerPanel.MidiNote)] = _midiNote;
        }
        
        InvokeAsync(StateHasChanged);
    }

    /// <summary />
    private void SelectPanel(ComponentMetadata component)
    {
        _selectedComponent = component;
    }

    private void SelectBottomPanel(ComponentMetadata component)
    {
        _selectedBottomComponent = component;
    }

    /// <summary />
    private bool IsPresetsPanelOpen => _selectedBottomComponent?.Type == typeof(PresetsPanel);

    /// <summary>
    /// The tone lists take the place of the piano
    /// </summary>
    private void TogglePresetsPanel()
    {
        SelectBottomPanel(BottomComponents[IsPresetsPanelOpen ? nameof(KeyboardPanel) : nameof(PresetsPanel)]);
    }

    /// <summary>
    /// Get indexes for the LCD Menu according to the displayed panels
    /// </summary>
    private List<int> GetActiveMenuIndexes()
    {
        List<int> indexes = [];

        switch (_selectedComponent?.Type.Name)
        {
            case nameof(TonesPanel): indexes.Add(0); break;
            case nameof(TrackerPanel): indexes.Add(1); break;
            case nameof(SettingsPanel): indexes.Add(3); break;
        }

        if (IsPresetsPanelOpen) indexes.Add(2);

        return indexes;
    }

    /// <summary />
    private void OnToneClick(Tone tone) => SelectTone(tone, playPreview: true);

    /// <summary>
    /// The lists are used while playing: change the tone silently
    /// </summary>
    private void OnListToneClick(Tone tone) => SelectTone(tone, playPreview: false);

    /// <summary />
    private void OnToneAdd(Tone tone)
    {
        ToneListService.AddTone(tone.Num!);

        if (!IsPresetsPanelOpen)
        {
            TogglePresetsPanel();
        }
    }

    /// <summary />
    private void SelectTone(Tone tone, bool playPreview)
    {
        _selectedtone = tone;

        JsModule?.InvokeVoid("sendProgramChange", 4, tone.MSB, tone.LSB, tone.PC, playPreview);
        UpdateMainContent();
    }

    /// <summary />
    private void OnClickPlay(List<Note> rawMidiKeys)
    {
        int tempo = 20;
        int noteDuration = 500;

        JsModule?.InvokeVoid("playSequence", rawMidiKeys, noteDuration, tempo);
    }

    /// <summary />
    private void NoYetCode()
    {
        js.InvokeVoid("alert", "Not yet implement");
    }

    /// <summary />
    private void UpdateMainContent()
    {
        if (_selectedtone == null) return;

        _mainContent = $@"{_selectedtone.Num} {_selectedtone.Category}
                        <br /><br />
                        <span class='lcd-tall'>{_selectedtone.Name}</span>
                        <br />
                        <span class='lcd-small'>PR--- Style</span>";
    }

    /// <summary />
    public void Dispose()
    {
        JsModule?.Dispose();
    }
}
