using System.Text.Json.Serialization;

namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Everything the app remembers for the user.
/// </summary>
public class AppConfig
{
    public const int CurrentVersion = 1;
    public const int MaxSampleDelay = 100;
    public const int MinComputerKeysStart = 36;
    public const int MaxComputerKeysStart = 72;

    /// <summary>
    /// Required, so that an unrelated JSON file is not taken for an empty configuration.
    /// </summary>
    [JsonRequired]
    public int Version { get; set; } = CurrentVersion;

    /// <summary>
    /// Color of the app, null for the default one.
    /// Not an enum: an unknown value would make the whole configuration unreadable.
    /// </summary>
    public string? Theme { get; set; }

    /// <summary>
    /// Name of the active list
    /// </summary>
    public string? SelectedToneList { get; set; }

    [JsonRequired]
    public List<ToneList> ToneLists { get; set; } = [];

    /// <summary>
    /// Audio input chosen in this browser (deviceId), null for an automatic choice
    /// </summary>
    public string? AudioInputId { get; set; }

    /// <summary>
    /// Delay of the samples compared to the GO:KEYS, in ms. Negative to play them earlier.
    /// </summary>
    public int SampleDelay { get; set; }

    /// <summary>
    /// Plays the notes with the computer keyboard, in the tracker
    /// </summary>
    public bool ComputerKeys { get; set; }

    /// <summary>
    /// Note of the first key of the lower row (Z, or W on a French keyboard). Always a C.
    /// </summary>
    public int ComputerKeysStart { get; set; } = 48;

    /// <summary>
    /// Name of the active pattern
    /// </summary>
    public string? SelectedPattern { get; set; }

    /// <summary>
    /// Not required: the first configurations were saved without patterns.
    /// </summary>
    public List<Pattern> Patterns { get; set; } = [];

    /// <summary>
    /// Name of the active song
    /// </summary>
    public string? SelectedSong { get; set; }

    /// <summary>
    /// Not required, as the patterns.
    /// </summary>
    public List<Song> Songs { get; set; } = [];

    /// <summary>
    /// The example module is imported only once: once deleted, it does not come back.
    /// </summary>
    public bool ExampleImported { get; set; }
}

[JsonSourceGenerationOptions(WriteIndented = true, PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(AppConfig))]
internal partial class AppConfigJsonContext : JsonSerializerContext;
