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
    /// Saves the name, the root key or the volume.
    /// </summary>
    Task UpdateAsync(Sample sample);

    Task DeleteAsync(Sample sample);

    Task PlayAsync(Sample sample);
}
