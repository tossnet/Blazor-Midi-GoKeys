namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Imports the Amiga modules (.mod) as patterns and samples.
/// </summary>
public interface IModuleService
{
    /// <summary>
    /// Adds all the patterns of the song, and selects the first one. Adds nothing when there is an error.
    /// </summary>
    Task<ModuleImport> ImportAsync(string fileName, byte[] file);

    /// <summary>
    /// Imports the module delivered with the app, the first time only. Silent: the app works without it.
    /// </summary>
    Task ImportExampleAsync();

    /// <summary>
    /// Deletes the patterns of a module, then its samples that no other pattern uses.
    /// </summary>
    Task RemoveAsync(string module);

    /// <summary>
    /// True if a song, a pattern or a sample already uses this module name.
    /// </summary>
    bool IsNameUsed(string name);
}

/// <param name="Message">What was imported, or the error</param>
public record ModuleImport(bool IsSuccess, string Message);
