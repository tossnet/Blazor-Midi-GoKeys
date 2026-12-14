namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Patterns played one after the other. The same pattern can appear several times.
/// </summary>
public class Song
{
    public string Name { get; set; } = string.Empty;

    /// <summary>
    /// Amiga module it was imported from (<see cref="Pattern.Module"/>), null for the other songs.
    /// </summary>
    public string? Module { get; set; }

    /// <summary>
    /// Names of the patterns (<see cref="Pattern.Name"/>)
    /// </summary>
    public List<string> Patterns { get; set; } = [];
}
