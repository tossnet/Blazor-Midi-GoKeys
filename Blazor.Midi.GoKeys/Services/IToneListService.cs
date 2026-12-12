namespace Blazor.Midi.GoKeys.Services;

public interface IToneListService
{
    IReadOnlyList<ToneList> Lists { get; }

    /// <summary>
    /// Active list, null only when there is no list.
    /// </summary>
    ToneList? Selected { get; }

    /// <summary>
    /// Position of the current tone in the active list, -1 if none. Not saved.
    /// </summary>
    int CurrentIndex { get; set; }

    /// <summary>
    /// Creates a list and selects it. Returns the error, or null.
    /// </summary>
    string? Create(string name);

    /// <summary>
    /// Renames the active list. Returns the error, or null.
    /// </summary>
    string? Rename(string name);

    /// <summary>
    /// Deletes the active list.
    /// </summary>
    void Delete();

    void Select(string name);

    void AddTone(string num);

    void RemoveToneAt(int index);

    /// <summary>
    /// Swaps a tone with the previous (-1) or next (+1) one.
    /// </summary>
    void MoveTone(int index, int offset);
}
