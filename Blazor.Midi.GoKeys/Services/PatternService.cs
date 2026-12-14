namespace Blazor.Midi.GoKeys.Services;

public class PatternService(IAppConfigService configService) : IPatternService
{
    public IReadOnlyList<Pattern> Patterns => configService.Config.Patterns;

    public Pattern? Selected => Find(configService.Config.SelectedPattern) ?? Patterns.FirstOrDefault();

    public string? Create(string name)
    {
        name = name.Trim();
        if (CheckName(name, null) is string error) return error;

        configService.Config.Patterns.Add(new Pattern { Name = name });
        Select(name);
        return null;
    }

    public Pattern GetOrCreate()
    {
        if (Selected is null)
        {
            Create("Pattern 1");
        }

        return Selected!;
    }

    public string? Rename(string name)
    {
        if (Selected is not Pattern pattern) return null;

        name = name.Trim();
        if (CheckName(name, pattern) is string error) return error;

        pattern.Name = name;
        Select(name);
        return null;
    }

    public void Delete()
    {
        if (Selected is not Pattern pattern) return;

        configService.Config.Patterns.Remove(pattern);
        configService.Config.SelectedPattern = Patterns.FirstOrDefault()?.Name;
        configService.Save();
    }

    public void Select(string name)
    {
        configService.Config.SelectedPattern = name;
        configService.Save();
    }

    public void AddRange(List<Pattern> patterns)
    {
        configService.Config.Patterns.AddRange(patterns);
        Select(patterns[0].Name);
    }

    public void RemoveModule(string module)
    {
        configService.Config.Patterns.RemoveAll(p => p.Module == module);
        configService.Config.SelectedPattern = Selected?.Name;
        configService.Save();
    }

    public void SetBpm(int bpm)
    {
        GetOrCreate().Bpm = Math.Clamp(bpm, Pattern.MinBpm, Pattern.MaxBpm);
        configService.Save();
    }

    private Pattern? Find(string? name)
        => Patterns.FirstOrDefault(p => string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase));

    private string? CheckName(string name, Pattern? renamed)
    {
        if (name.Length == 0) return "The name cannot be empty.";

        var existing = Find(name);
        return existing is null || existing == renamed ? null : $"A pattern named '{existing.Name}' already exists.";
    }
}
