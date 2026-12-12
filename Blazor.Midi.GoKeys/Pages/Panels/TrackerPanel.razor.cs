using Microsoft.AspNetCore.Components;

namespace Blazor.Midi.GoKeys.Pages;

public partial class TrackerPanel
{
    /// <summary />
    [Parameter]
    public Note? MidiNote { get; set; }

    /// <summary />
    [Parameter]
    public List<Note> RawMidiKeys { get; set; } = new();

    /// <summary />
    [Parameter]
    public EventCallback<List<Note>> PlayCallback { get; set; }

    public List<string> Pattern { get; set; } = new();

    private bool _isInitialized;
    private Note? _lastMidiNote;

    /// <summary />
    public override async Task SetParametersAsync(ParameterView parameters)
    {
        await base.SetParametersAsync(parameters);

        RawMidiKeys ??= new List<Note>();

        if (!_isInitialized)
        {
            // Panel (re)opened: show the notes already recorded, MidiNote is an old one
            _isInitialized = true;
            _lastMidiNote = MidiNote;
            Pattern.AddRange(RawMidiKeys.Select(FormatNote));
            return;
        }

        // Parameters are also set on each parent render: each received note is a new instance, record it only once
        if (MidiNote is null || ReferenceEquals(MidiNote, _lastMidiNote))
        {
            return;
        }

        _lastMidiNote = MidiNote;
        RawMidiKeys.Add(MidiNote);
        Pattern.Add(FormatNote(MidiNote));
        Console.WriteLine($" Key: {MidiNote.Key} {MidiNote.Velocity} note: {GetNoteName(MidiNote.Key)}");
    }

    /// <summary />
    private string FormatNote(Note note) => $"{GetNoteName(note.Key)} --{GetVelocity(note.Velocity)}";

    /// <summary />
    public string GetNoteName(int key)
    {
        string[] noteNames = { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" };

        // Calculer l'octave (chaque octave contient 12 notes)
        int octave = (key / 12) + 1;

        // Calculer quelle note dans l'octave (0-11)
        int noteIndex = key % 12;

        if (noteNames[noteIndex].Length == 1)
        {
            return $"{noteNames[noteIndex]}-{octave}";
        }

        return $"{noteNames[noteIndex]}{octave}";
    }

    /// <summary />
    public string GetVelocity(int velocity)
    {
        // C is the code from ProTracker for volume note ^^
        return $"C{velocity:X2}";
    }

    private void OnClickNew()
    {
        RawMidiKeys?.Clear();
        Pattern.Clear();
    }

    private async Task OnClickPlay()
    {
        await PlayCallback.InvokeAsync(RawMidiKeys);
    }
}
