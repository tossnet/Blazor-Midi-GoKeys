namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Named and ordered list of tones. The same tone can appear several times.
/// </summary>
public class ToneList
{
    public string Name { get; set; } = string.Empty;

    /// <summary>
    /// Tone numbers (<see cref="Tone.Num"/>)
    /// </summary>
    public List<string> Tones { get; set; } = [];
}
