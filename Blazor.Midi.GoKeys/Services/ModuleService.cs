namespace Blazor.Midi.GoKeys.Services;

public class ModuleService(IAppConfigService configService, IPatternService patternService, ISampleService sampleService,
    HttpClient httpClient) : IModuleService
{
    // Case-sensitive on GitHub Pages
    private const string ExampleFile = "Enigma.mod";

    public async Task ImportExampleAsync()
    {
        if (configService.Config.ExampleImported) return;

        byte[] file;
        try
        {
            file = await httpClient.GetByteArrayAsync($"data/{ExampleFile}");
        }
        catch (HttpRequestException ex)
        {
            Console.WriteLine($"The example module could not be read. {ex.Message}");
            return;
        }

        // Do not change the pattern of a user who already has some
        var previousPattern = patternService.Selected?.Name;

        var import = await ImportAsync(ExampleFile, file);
        if (!import.IsSuccess)
        {
            Console.WriteLine(import.Message);
            return;
        }

        if (previousPattern is not null)
        {
            patternService.Select(previousPattern);
        }

        configService.Config.ExampleImported = true;
        configService.Save();
    }

    public async Task<ModuleImport> ImportAsync(string fileName, byte[] file)
    {
        if (!ModuleReader.TryRead(file, out var module, out var error))
        {
            return new ModuleImport(false, $"'{fileName}' was not imported: {error}");
        }

        var name = FreeName.Get(module.Title.Length > 0 ? module.Title : GetTitle(fileName), IsNameUsed);

        var samples = new Dictionary<int, Sample>();
        foreach (var source in module.Samples)
        {
            var sampleName = FreeName.Get(source.Name.Length > 0 ? source.Name : $"{name} {source.Number:00}", n => sampleService.CheckName(n) is not null);
            var sample = new Sample(Guid.NewGuid().ToString(), sampleName, source.RootKey, 100, source.Audio.Length,
                source.IsLooped, source.LoopStart, source.LoopEnd, name);

            if (!await sampleService.ImportAsync(sample, source.Audio, source.SampleRate))
            {
                await DeleteSamplesAsync(samples.Values);
                return new ModuleImport(false, $"'{fileName}' was not imported: its samples could not be saved in this browser.");
            }

            samples.Add(source.Number, sample);
        }

        // When nothing can be saved, the user already knows it
        var couldSave = configService.StorageError is null;
        var previousPattern = patternService.Selected?.Name;

        List<Pattern> patterns = [.. module.Patterns.Select((p, i) => new Pattern
        {
            Name = $"{name} {i + 1:00}",
            Bpm = p.Bpm,
            PlayedRows = p.PlayedRows,
            Module = name,
            TrackSamples = [.. p.TrackSamples.Select(number => samples[number].Id)],
            Notes = p.Notes
        })];
        patternService.AddSong(patterns, new Song { Name = name, Module = name, Patterns = [.. module.Order.Select(i => patterns[i].Name)] });

        if (couldSave && configService.StorageError is not null)
        {
            await RemoveAsync(name);
            if (previousPattern is not null)
            {
                patternService.Select(previousPattern);
            }

            return new ModuleImport(false, $"'{fileName}' was not imported: there is not enough space in the browser storage. Delete some patterns first.");
        }

        var message = $"'{name}' is imported: {module.Patterns.Count} pattern(s), {samples.Count} sample(s). Press \"play\" to play them all.";
        if (module.HasIgnoredEffects)
        {
            message += " Some of its effects are not played.";
        }

        if (module.IgnoredNoteCount > 0)
        {
            message += $" {module.IgnoredNoteCount} note(s) are missing: they need more than {Pattern.MaxColumns} tracks.";
        }

        return new ModuleImport(true, message);
    }

    public async Task RemoveAsync(string module)
    {
        patternService.RemoveModule(module);

        var usedIds = patternService.Patterns.SelectMany(p => p.TrackSamples).ToHashSet();
        await DeleteSamplesAsync(sampleService.Samples.Where(s => s.Module == module && !usedIds.Contains(s.Id)));
    }

    private async Task DeleteSamplesAsync(IEnumerable<Sample> samples)
    {
        foreach (var sample in samples.ToList())
        {
            await sampleService.DeleteAsync(sample);
        }
    }

    /// <summary>
    /// On the Amiga, the type comes first: mod.title
    /// </summary>
    private static string GetTitle(string fileName)
    {
        var title = fileName.StartsWith("mod.", StringComparison.OrdinalIgnoreCase) ? fileName[4..] : Path.GetFileNameWithoutExtension(fileName);
        return string.IsNullOrWhiteSpace(title) ? "Module" : title.Trim();
    }

    public bool IsNameUsed(string name)
        => patternService.Patterns.Any(p => string.Equals(p.Module, name, StringComparison.OrdinalIgnoreCase)
                || p.Name.StartsWith($"{name} ", StringComparison.OrdinalIgnoreCase))
            || configService.Config.Songs.Any(s => string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase)
                || string.Equals(s.Module, name, StringComparison.OrdinalIgnoreCase))
            || sampleService.Samples.Any(s => string.Equals(s.Module, name, StringComparison.OrdinalIgnoreCase));
}
