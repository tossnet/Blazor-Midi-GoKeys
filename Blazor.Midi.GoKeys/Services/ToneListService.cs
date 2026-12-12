namespace Blazor.Midi.GoKeys.Services;

public class ToneListService(IAppConfigService configService) : IToneListService
{
    private int _currentIndex = -1;
    private ToneList? _currentIndexList;

    public IReadOnlyList<ToneList> Lists => configService.Config.ToneLists;

    public ToneList? Selected => Find(configService.Config.SelectedToneList) ?? Lists.FirstOrDefault();

    // The position belongs to one list: there is none when another one is selected, or after loading a file
    public int CurrentIndex
    {
        get => Selected is not null && ReferenceEquals(Selected, _currentIndexList) ? _currentIndex : -1;
        set
        {
            _currentIndexList = Selected;
            _currentIndex = value;
        }
    }

    public string? Create(string name)
    {
        name = name.Trim();
        if (CheckName(name, null) is string error) return error;

        configService.Config.ToneLists.Add(new ToneList { Name = name });
        Select(name);
        return null;
    }

    public string? Rename(string name)
    {
        if (Selected is not ToneList list) return null;

        name = name.Trim();
        if (CheckName(name, list) is string error) return error;

        list.Name = name;
        Select(name);
        return null;
    }

    public void Delete()
    {
        if (Selected is not ToneList list) return;

        configService.Config.ToneLists.Remove(list);
        configService.Config.SelectedToneList = Lists.FirstOrDefault()?.Name;
        configService.Save();
    }

    public void Select(string name)
    {
        configService.Config.SelectedToneList = name;
        configService.Save();
    }

    public void AddTone(string num)
    {
        if (Selected is not ToneList list) return;

        list.Tones.Add(num);
        configService.Save();
    }

    public void RemoveToneAt(int index)
    {
        if (Selected is not ToneList list) return;

        var current = CurrentIndex;
        list.Tones.RemoveAt(index);

        if (index == current)
        {
            CurrentIndex = -1;
        }
        else if (index < current)
        {
            CurrentIndex = current - 1;
        }

        configService.Save();
    }

    public void MoveTone(int index, int offset)
    {
        var target = index + offset;
        if (Selected is not ToneList list || target < 0 || target >= list.Tones.Count) return;

        var current = CurrentIndex;
        (list.Tones[index], list.Tones[target]) = (list.Tones[target], list.Tones[index]);

        // The current tone stays the same
        if (current == index)
        {
            CurrentIndex = target;
        }
        else if (current == target)
        {
            CurrentIndex = index;
        }

        configService.Save();
    }

    private ToneList? Find(string? name)
        => Lists.FirstOrDefault(l => string.Equals(l.Name, name, StringComparison.OrdinalIgnoreCase));

    private string? CheckName(string name, ToneList? renamed)
    {
        if (name.Length == 0) return "The name cannot be empty.";

        var existing = Find(name);
        return existing is null || existing == renamed ? null : $"A list named '{existing.Name}' already exists.";
    }
}
