namespace Blazor.Midi.GoKeys.Models;

/// <summary>
/// Content of an Amiga module, see ModuleReader.
/// </summary>
/// <param name="Order">Song: indexes in <paramref name="Patterns"/></param>
/// <param name="Samples">Only those used by the patterns</param>
/// <param name="IgnoredNoteCount">Notes that needed more tracks than a pattern can have</param>
public record Module(string Title, List<ModulePattern> Patterns, List<int> Order, List<ModuleSample> Samples, bool HasIgnoredEffects, int IgnoredNoteCount);

/// <param name="PlayedRows">Less than 64 when the song jumps before the end of the pattern</param>
/// <param name="TrackSamples">Sample of each track: <see cref="ModuleSample.Number"/></param>
public record ModulePattern(int Bpm, int PlayedRows, List<int> TrackSamples, List<PatternNote> Notes);

/// <param name="Audio">8 bits, signed</param>
/// <param name="SampleRate">Speed at which the sample gives <paramref name="RootKey"/></param>
/// <param name="Volume">From 0 to 64, already applied to the notes</param>
public record ModuleSample(int Number, string Name, byte[] Audio, double SampleRate, int RootKey, int Volume,
    bool IsLooped, int LoopStart, int LoopEnd);
