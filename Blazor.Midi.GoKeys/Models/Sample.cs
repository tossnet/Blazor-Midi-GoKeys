namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Sound recorded in the app or imported from a module, played by the computer. Its audio is only known by SampleList.razor.ts.
/// </summary>
/// <param name="RootKey">Note heard when the sample is played at its original speed</param>
/// <param name="Volume">Percentage</param>
/// <param name="FrameCount">Length of the audio. The loop uses the same unit</param>
/// <param name="IsLooped">The part between LoopStart and LoopEnd is repeated as long as the note is held</param>
/// <param name="Module">Module it was imported with (<see cref="Pattern.Module"/>), null if it was recorded in the app</param>
public record Sample(string Id, string Name, int RootKey, int Volume, int FrameCount,
    bool IsLooped = false, int LoopStart = 0, int LoopEnd = 0, string? Module = null)
{
    /// <summary>
    /// The first time, loops over the end of the sound: its beginning is the attack.
    /// </summary>
    public Sample ToggleLoop()
        => IsLooped || LoopEnd > LoopStart
            ? this with { IsLooped = !IsLooped }
            : this with { IsLooped = true, LoopStart = FrameCount / 2, LoopEnd = (int)(FrameCount * 0.9) };
}

/// <param name="Sample">Null when the recording cannot be used, see <paramref name="Error"/></param>
/// <param name="IsCut">The recording was too long</param>
public record SampleCreation(Sample? Sample, bool IsCut, string? Error);
