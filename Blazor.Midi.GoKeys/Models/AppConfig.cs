using System.Text.Json.Serialization;

namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Everything the app remembers for the user.
/// </summary>
public class AppConfig
{
    public const int CurrentVersion = 1;
    public const int MaxSampleDelay = 100;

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
    /// Name of the active pattern
    /// </summary>
    public string? SelectedPattern { get; set; }

    /// <summary>
    /// Not required: the first configurations were saved without patterns.
    /// </summary>
    public List<Pattern> Patterns { get; set; } = [];
}

[JsonSourceGenerationOptions(WriteIndented = true, PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(AppConfig))]
internal partial class AppConfigJsonContext : JsonSerializerContext;
