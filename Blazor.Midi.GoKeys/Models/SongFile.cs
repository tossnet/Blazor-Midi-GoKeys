using System.Text.Json.Serialization;

namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// A song with all it needs to be played on another computer: its patterns and its samples.
/// The file is this JSON, compressed with gzip. SampleList.razor.ts adds the audio of each sample
/// (<c>sampleRate</c> and <c>channels</c>), which never comes to C#.
/// </summary>
public class SongFile
{
    public const string FormatName = "gokeys-song";
    public const int CurrentVersion = 1;
    public const string Extension = ".gksong";

    /// <summary>
    /// Required, so that an unrelated JSON file is not taken for an empty song.
    /// </summary>
    [JsonRequired]
    public string Format { get; set; } = FormatName;

    [JsonRequired]
    public int Version { get; set; } = CurrentVersion;

    [JsonRequired]
    public Song Song { get; set; } = new();

    /// <summary>
    /// Each pattern of the song once
    /// </summary>
    public List<Pattern> Patterns { get; set; } = [];

    /// <summary>
    /// The samples that the patterns use. <see cref="Sample.Id"/> links them to <see cref="Pattern.TrackSamples"/>.
    /// </summary>
    public List<Sample> Samples { get; set; } = [];
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(SongFile))]
internal partial class SongFileJsonContext : JsonSerializerContext;
