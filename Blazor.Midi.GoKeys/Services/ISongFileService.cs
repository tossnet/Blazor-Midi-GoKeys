namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Song files (<see cref="SongFile"/>): a song with its patterns and samples, to give it to someone else.
/// </summary>
public interface ISongFileService
{
    /// <summary>
    /// Downloads the song file.
    /// </summary>
    Task ExportAsync(Song song);

    /// <summary>
    /// Adds the song of the file read by <see cref="ISampleService.ReadSongFileAsync"/>, with its patterns and samples.
    /// The names already used get a number: nothing is replaced. Adds nothing when there is an error.
    /// </summary>
    Task<ModuleImport> ImportAsync(string fileName, string? json);
}
