namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Library of samples, kept in this browser (IndexedDB) and not in the configuration: they are too big.
/// </summary>
public interface ISampleService
{
    IReadOnlyList<Sample> Samples { get; }

    /// <summary>
    /// Problem met while reading or writing the samples, null when all is well.
    /// </summary>
    string? Error { get; }

    event Action? Changed;

    Task InitializeAsync();

    /// <summary>
    /// Null if the sample was deleted, or comes from another browser.
    /// </summary>
    Sample? Find(string? id);

    /// <summary>
    /// Returns the error, or null when the name can be used.
    /// </summary>
    string? CheckName(string name, Sample? renamed = null);

    /// <summary>
    /// Adds a sample already saved by the JS module.
    /// </summary>
    void Add(Sample sample);

    /// <summary>
    /// Saves a sample that was not recorded in the app. Returns false if it could not be saved.
    /// </summary>
    /// <param name="audio">8 bits, signed, mono</param>
    Task<bool> ImportAsync(Sample sample, byte[] audio, double sampleRate);

    /// <summary>
    /// Saves a sample of the song file read by <see cref="ReadSongFileAsync"/>. Returns false if it could not be saved,
    /// or if the file has no audio for it.
    /// </summary>
    /// <param name="fileSampleId">Its id in the file: the sample gets a new one</param>
    Task<bool> ImportFromFileAsync(Sample sample, string fileSampleId);

    /// <summary>
    /// Downloads a song file: the JS module adds the audio of its samples to the JSON.
    /// </summary>
    Task ExportSongFileAsync(string fileName, string json);

    /// <summary>
    /// Reads the file chosen in an input. The JS module keeps the audio for <see cref="ImportFromFileAsync"/>,
    /// until <see cref="ClearPendingAudio"/>.
    /// </summary>
    Task<SongFileRead> ReadSongFileAsync(string inputId);

    void ClearPendingAudio();

    /// <summary>
    /// Saves the name, the root key, the volume or the loop.
    /// </summary>
    Task UpdateAsync(Sample sample);

    Task DeleteAsync(Sample sample);

    Task PlayAsync(Sample sample);
}

/// <param name="IsSongFile">False for another kind of file, such as an Amiga module</param>
/// <param name="Json">The song file without its audio, null if it cannot be read</param>
public record SongFileRead(bool IsSongFile, string? Json);
