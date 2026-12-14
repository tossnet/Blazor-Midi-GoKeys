using System.Buffers.Binary;
using System.Text;

namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Writes a pattern as a Standard MIDI File: a track for the tempo, then one per sound.
/// </summary>
public static class MidiFileWriter
{
    private const int TicksPerBeat = 480;
    private const int TicksPerRow = TicksPerBeat / Pattern.RowsPerBeat;

    // From 0. The GO:KEYS only receives on channel 4
    private const int KeyboardChannel = 3;

    // For the samples: without the channel of the GO:KEYS, nor the one of the drums (10)
    private static readonly int[] OtherChannels = [0, 1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

    /// <param name="tone">Tone of the GO:KEYS, null if unknown</param>
    /// <param name="getSoundName">Name of a sample, or of the GO:KEYS for null</param>
    public static byte[] Write(Pattern pattern, Tone? tone, Func<string?, string> getSoundName)
    {
        // The GO:KEYS first, then the samples in the order of the tracks
        var sounds = pattern.Notes
            .Where(n => n.Row < pattern.PlayedRows)
            .OrderBy(n => n.Column)
            .GroupBy(n => pattern.GetSampleId(n.Column))
            .OrderBy(g => g.Key is not null)
            .ToList();

        var file = new List<byte>();
        AddChunk(file, "MThd", [0, 1, .. ToBytes((short)(sounds.Count + 1)), .. ToBytes((short)TicksPerBeat)]);
        AddChunk(file, "MTrk", GetTempoTrack(pattern));

        var sampleCount = 0;
        foreach (var sound in sounds)
        {
            var isKeyboard = sound.Key is null;
            var channel = isKeyboard ? KeyboardChannel : OtherChannels[sampleCount++ % OtherChannels.Length];
            AddChunk(file, "MTrk", GetNotesTrack([.. sound], pattern.PlayedRows, channel, getSoundName(sound.Key), isKeyboard ? tone : null));
        }

        return [.. file];
    }

    private static List<byte> GetTempoTrack(Pattern pattern)
    {
        var track = new List<byte>();
        AddMeta(track, 0x03, Encoding.UTF8.GetBytes(pattern.Name));

        // Microseconds per beat, on 3 bytes
        AddMeta(track, 0x51, ToBytes((int)Math.Round(60_000_000.0 / pattern.Bpm))[1..]);

        // 4/4, 24 clocks per click, 8 thirty-second notes per beat
        AddMeta(track, 0x58, [4, 2, 24, 8]);

        AddEndOfTrack(track, 0);
        return track;
    }

    private static List<byte> GetNotesTrack(List<PatternNote> notes, int rowCount, int channel, string name, Tone? tone)
    {
        var track = new List<byte>();
        AddMeta(track, 0x03, Encoding.UTF8.GetBytes(name));

        if (tone is not null)
        {
            // Same messages as sendProgramChange in Home.razor.ts
            track.AddRange([0, (byte)(0xB0 | channel), 0x00, (byte)tone.MSB]);
            track.AddRange([0, (byte)(0xB0 | channel), 0x20, (byte)tone.LSB]);
            track.AddRange([0, (byte)(0xC0 | channel), (byte)(tone.PC - 1)]);
        }

        // A key is released before it is played again on the same row
        var events = notes
            .SelectMany(n => new[]
            {
                (Row: n.Row, IsOn: true, n.Key, n.Velocity),
                (Row: GetEndRow(n, notes, rowCount), IsOn: false, n.Key, Velocity: 0)
            })
            .OrderBy(e => e.Row)
            .ThenBy(e => e.IsOn);

        var previousRow = 0;
        foreach (var (row, isOn, key, velocity) in events)
        {
            AddVariableLength(track, (row - previousRow) * TicksPerRow);
            track.AddRange([(byte)((isOn ? 0x90 : 0x80) | channel), (byte)key, (byte)velocity]);
            previousRow = row;
        }

        // With the empty rows, to play the file in a loop
        AddEndOfTrack(track, (rowCount - previousRow) * TicksPerRow);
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

    private static void AddMeta(List<byte> track, byte type, byte[] content)
    {
        track.AddRange([0, 0xFF, type]);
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
