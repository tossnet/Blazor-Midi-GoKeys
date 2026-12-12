using System.Diagnostics.CodeAnalysis;

namespace Blazor.Midi.GoKeys.Services;

public interface IAppConfigService
{
    AppConfig Config { get; }

    /// <summary>
    /// Problem met while reading or writing the browser storage, null when all is well.
    /// </summary>
    string? StorageError { get; }

    /// <summary>
    /// Raised each time the configuration is modified.
    /// </summary>
    event Action? Changed;

    /// <summary>
    /// Reads the configuration from the browser storage.
    /// </summary>
    void Load();

    /// <summary>
    /// Writes the configuration to the browser storage.
    /// </summary>
    void Save();

    string Export();

    /// <summary>
    /// Reads and checks a configuration file, without applying it.
    /// </summary>
    bool TryParse(string json, [NotNullWhen(true)] out AppConfig? config, [NotNullWhen(false)] out string? error);

    /// <summary>
    /// Replaces the whole configuration, and saves it.
    /// </summary>
    void Replace(AppConfig config);
}
