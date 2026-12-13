namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Sound recorded in the app, played by the computer. Its audio is only known by SampleList.razor.ts.
/// </summary>
/// <param name="RootKey">Note heard when the sample is played at its original speed</param>
/// <param name="Volume">Percentage</param>
public record Sample(string Id, string Name, int RootKey, int Volume);

/// <param name="Sample">Null when the recording cannot be used, see <paramref name="Error"/></param>
/// <param name="IsCut">The recording was too long</param>
public record SampleCreation(Sample? Sample, bool IsCut, string? Error);
