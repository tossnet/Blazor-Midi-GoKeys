using System.Buffers.Binary;
using System.Text;

namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Writes the patterns of a song, one after the other, as a Standard MIDI File: a track for the tempo, then one per sound.
/// </summary>
public static class MidiFileWriter
{
    private const int TicksPerBeat = 480;
    private const int TicksPerRow = TicksPerBeat / Pattern.RowsPerBeat;

    // From 0. The GO:KEYS only receives on channel 4
    private const int KeyboardChannel = 3;

    // For the samples: without the channel of the GO:KEYS, nor the one of the drums (10)
    private static readonly int[] OtherChannels = [0, 1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

    /// <param name="patterns">In the order of the song: the same pattern can appear several times</param>
    /// <param name="getTone">Tone of the GO:KEYS for a pattern, null if unknown</param>
    /// <param name="getSoundName">Name of a sample, or of the GO:KEYS for null</param>
    public static byte[] Write(string name, IReadOnlyList<Pattern> patterns, Func<Pattern, Tone?> getTone, Func<string?, string> getSoundName)
    {
        // Start of each pattern, in ticks
        var starts = new int[patterns.Count + 1];
        for (var i = 0; i < patterns.Count; i++)
        {
            starts[i + 1] = starts[i] + patterns[i].PlayedRows * TicksPerRow;
        }

        // The GO:KEYS first, then the samples in the order they appear
        var sounds = patterns
            .SelectMany(pattern => pattern.Notes
                .Where(n => n.Row < pattern.PlayedRows)
                .OrderBy(n => n.Column)
                .Select(n => pattern.GetSampleId(n.Column)))
            .Distinct()
            .OrderBy(sampleId => sampleId is not null)
            .ToList();

        var file = new List<byte>();
        AddChunk(file, "MThd", [0, 1, .. ToBytes((short)(sounds.Count + 1)), .. ToBytes((short)TicksPerBeat)]);
        AddChunk(file, "MTrk", GetTempoTrack(name, patterns, starts));

        var sampleCount = 0;
        foreach (var sampleId in sounds)
        {
            var isKeyboard = sampleId is null;
            var channel = isKeyboard ? KeyboardChannel : OtherChannels[sampleCount++ % OtherChannels.Length];
            AddChunk(file, "MTrk", GetNotesTrack(patterns, starts, sampleId, channel, getSoundName(sampleId), isKeyboard ? getTone : null));
        }

        return [.. file];
    }

    /// <summary>
    /// A tempo change at the start of each pattern whose BPM differs from the previous one
    /// </summary>
    private static List<byte> GetTempoTrack(string name, IReadOnlyList<Pattern> patterns, int[] starts)
    {
        var track = new List<byte>();
        AddMeta(track, 0x03, Encoding.UTF8.GetBytes(name));

        // 4/4, 24 clocks per click, 8 thirty-second notes per beat
        AddMeta(track, 0x58, [4, 2, 24, 8]);

        int? bpm = null;
        var previousTick = 0;
        for (var i = 0; i < patterns.Count; i++)
        {
            if (patterns[i].Bpm == bpm) continue;

            bpm = patterns[i].Bpm;

            // Microseconds per beat, on 3 bytes
            AddMeta(track, 0x51, ToBytes((int)Math.Round(60_000_000.0 / bpm.Value))[1..], starts[i] - previousTick);
            previousTick = starts[i];
        }

        AddEndOfTrack(track, starts[^1] - previousTick);
        return track;
    }

    /// <param name="getTone">Only for the GO:KEYS: as when the song is played, a pattern without tone keeps the previous one</param>
    private static List<byte> GetNotesTrack(IReadOnlyList<Pattern> patterns, int[] starts, string? sampleId, int channel, string name, Func<Pattern, Tone?>? getTone)
    {
        var track = new List<byte>();
        AddMeta(track, 0x03, Encoding.UTF8.GetBytes(name));

        // At the same tick: the note offs, then the tone, then the note ons
        var events = new List<(int Tick, int Order, byte[] Message)>();
        Tone? currentTone = null;
        for (var i = 0; i < patterns.Count; i++)
        {
            var pattern = patterns[i];
            var start = starts[i];

            if (getTone?.Invoke(pattern) is Tone tone && tone != currentTone)
            {
                currentTone = tone;

                // Same messages as sendProgramChange in Home.razor.ts
                events.Add((start, 1, [(byte)(0xB0 | channel), 0x00, (byte)tone.MSB]));
                events.Add((start, 1, [(byte)(0xB0 | channel), 0x20, (byte)tone.LSB]));
                events.Add((start, 1, [(byte)(0xC0 | channel), (byte)(tone.PC - 1)]));
            }

            var notes = pattern.Notes
                .Where(n => n.Row < pattern.PlayedRows && pattern.GetSampleId(n.Column) == sampleId)
                .ToList();

            // A key is released before it is played again on the same row
            foreach (var note in notes)
            {
                events.Add((start + note.Row * TicksPerRow, 2, [(byte)(0x90 | channel), (byte)note.Key, (byte)note.Velocity]));
                events.Add((start + GetEndRow(note, notes, pattern.PlayedRows) * TicksPerRow, 0, [(byte)(0x80 | channel), (byte)note.Key, 0]));
            }
        }

        var previousTick = 0;
        foreach (var (tick, _, message) in events.OrderBy(e => e.Tick).ThenBy(e => e.Order))
        {
            AddVariableLength(track, tick - previousTick);
            track.AddRange(message);
            previousTick = tick;
        }

        // With the empty rows, to play the file in a loop
        AddEndOfTrack(track, starts[^1] - previousTick);
        return track;
    }

    /// <summary>
    /// Same rule as getPatternEvents in Home.razor.ts: at the latest when the key is played again, or at the end of the pattern.
    /// </summary>
    private static int GetEndRow(PatternNote note, List<PatternNote> notes, int rowCount)
        => notes
            .Where(n => n.Key == note.Key && n.Row > note.Row)
            .Select(n => n.Row)
            .Append(rowCount)
            .Append(note.Row + note.Length)
            .Min();

    private static void AddChunk(List<byte> file, string type, List<byte> content)
    {
        file.AddRange(Encoding.ASCII.GetBytes(type));
        file.AddRange(ToBytes(content.Count));
        file.AddRange(content);
    }

    private static void AddMeta(List<byte> track, byte type, byte[] content, int ticks = 0)
    {
        AddVariableLength(track, ticks);
        track.AddRange([0xFF, type]);
        AddVariableLength(track, content.Length);
        track.AddRange(content);
    }

    private static void AddEndOfTrack(List<byte> track, int ticks)
    {
        AddVariableLength(track, ticks);
        track.AddRange([0xFF, 0x2F, 0]);
    }

    /// <summary>
    /// 7 bits per byte, the high bit tells that another byte follows
    /// </summary>
    private static void AddVariableLength(List<byte> track, int value)
    {
        var position = track.Count;
        track.Add((byte)(value & 0x7F));

        while ((value >>= 7) > 0)
        {
            track.Insert(position, (byte)(value & 0x7F | 0x80));
        }
    }

    // Big-endian
    private static byte[] ToBytes(int value)
    {
        var bytes = new byte[sizeof(int)];
        BinaryPrimitives.WriteInt32BigEndian(bytes, value);
        return bytes;
    }

    private static byte[] ToBytes(short value)
    {
        var bytes = new byte[sizeof(short)];
        BinaryPrimitives.WriteInt16BigEndian(bytes, value);
        return bytes;
    }
}
