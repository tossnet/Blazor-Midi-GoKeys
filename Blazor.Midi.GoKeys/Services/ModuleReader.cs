using System.Buffers.Binary;
using System.Diagnostics.CodeAnalysis;
using System.Text;

namespace Blazor.Midi.GoKeys.Services;

/// <summary>
/// Reads the modules of the Amiga (.mod, 31 samples). Among the effects, only the volume, the tempo and the cuts are used.
/// </summary>
public static class ModuleReader
{
    private const int SampleCount = 31;
    private const int TitleLength = 20;
    private const int SampleNameLength = 22;
    private const int SampleHeaderLength = 30;
    private const int SongLengthOffset = TitleLength + SampleCount * SampleHeaderLength;
    private const int OrdersOffset = SongLengthOffset + 2;
    private const int OrderCount = 128;
    private const int SignatureOffset = OrdersOffset + OrderCount;
    private const int PatternsOffset = SignatureOffset + 4;
    private const int CellLength = 4;

    private const int MaxVolume = 64;
    private const int DefaultSpeed = 6;
    private const int DefaultTempo = 125;

    // C-2 of ProTracker, played at 8287 Hz (PAL)
    private const int MiddlePeriod = 428;
    private const int MiddleKey = 60;

    // An octave higher: some browsers refuse the sounds below 8000 Hz, which a negative finetune would give
    private const int RootKey = MiddleKey + 12;
    private const double RootSampleRate = 8287 * 2;

    public static bool TryRead(byte[] file, [NotNullWhen(true)] out Module? module, [NotNullWhen(false)] out string? error)
    {
        module = null;

        if (file.AsSpan().StartsWith("PP20"u8))
        {
            error = "it is compressed with PowerPacker: decompress it first.";
            return false;
        }

        if (file.Length < PatternsOffset || GetChannelCount(file) is not int channelCount)
        {
            error = "this is not an Amiga module with 31 samples.";
            return false;
        }

        var songLength = Math.Clamp((int)file[SongLengthOffset], 1, OrderCount);
        var orders = file.AsSpan(OrdersOffset, songLength).ToArray();
        var patternLength = Pattern.RowCount * channelCount * CellLength;

        // The patterns that are not in the song are also in the file, unless the end of the list is garbage
        var samplesOffset = PatternsOffset + (file.AsSpan(OrdersOffset, OrderCount).ToArray().Max() + 1) * patternLength;
        if (samplesOffset > file.Length)
        {
            samplesOffset = PatternsOffset + (orders.Max() + 1) * patternLength;
        }

        if (samplesOffset > file.Length)
        {
            error = "the file is incomplete.";
            return false;
        }

        var samples = ReadSamples(file, samplesOffset);
        var song = new SongReader(file, channelCount, samples);
        var (patterns, order) = song.Read(orders);
        var usedSamples = patterns.SelectMany(p => p.TrackSamples).ToHashSet();

        module = new Module(
            GetText(file.AsSpan(0, TitleLength)),
            patterns,
            order,
            [.. samples.Where(s => usedSamples.Contains(s.Number))],
            song.HasIgnoredEffects,
            song.IgnoredNoteCount);
        error = null;
        return true;
    }

    private static int? GetChannelCount(byte[] file)
        => Encoding.ASCII.GetString(file, SignatureOffset, 4) switch
        {
            "M.K." or "M!K!" or "FLT4" or "4CHN" => 4,
            "6CHN" => 6,
            "8CHN" => 8,
            _ => null
        };

    private static List<ModuleSample> ReadSamples(byte[] file, int audioOffset)
    {
        var samples = new List<ModuleSample>();
        for (var i = 0; i < SampleCount; i++)
        {
            var header = file.AsSpan(TitleLength + i * SampleHeaderLength, SampleHeaderLength);

            // The lengths are in words
            var length = BinaryPrimitives.ReadUInt16BigEndian(header[22..]) * 2;
            var loopStart = BinaryPrimitives.ReadUInt16BigEndian(header[26..]) * 2;
            var loopLength = BinaryPrimitives.ReadUInt16BigEndian(header[28..]) * 2;

            // From -8 to 7, in eighths of a semitone
            var finetune = header[24] & 0x0F;
            finetune = finetune > 7 ? finetune - 16 : finetune;

            // The end of the last sample is often missing
            var start = Math.Min(audioOffset, file.Length);
            var audio = file.AsSpan(start, Math.Min(length, file.Length - start)).ToArray();
            audioOffset += length;

            // One word means no loop
            var loopEnd = Math.Min(loopStart + loopLength, audio.Length);
            var isLooped = loopLength > 2 && loopEnd > loopStart;

            samples.Add(new ModuleSample(
                i + 1,
                GetText(header[..SampleNameLength]),
                audio.Length > 2 ? audio : [],
                RootSampleRate * Math.Pow(2, finetune / 96.0),
                RootKey,
                Math.Min((int)header[25], MaxVolume),
                isLooped,
                isLooped ? loopStart : 0,
                isLooped ? loopEnd : 0));
        }

        return samples;
    }

    private static string GetText(ReadOnlySpan<byte> bytes)
    {
        var end = bytes.IndexOf((byte)0);
        var text = Encoding.Latin1.GetString(end < 0 ? bytes : bytes[..end]);
        return string.Concat(text.Where(c => !char.IsControl(c))).Trim();
    }

    /// <summary>
    /// Reads the patterns in the order of the song: the tempo, and the sample and volume of each channel, go on from one to the next.
    /// </summary>
    private sealed class SongReader(byte[] file, int channelCount, List<ModuleSample> samples)
    {
        private readonly ChannelState[] _channels = [.. Enumerable.Range(0, channelCount).Select(_ => new ChannelState())];
        private int _speed = DefaultSpeed;
        private int _tempo = DefaultTempo;

        public bool HasIgnoredEffects { get; private set; }

        public int IgnoredNoteCount { get; private set; }

        public (List<ModulePattern> Patterns, List<int> Order) Read(byte[] orders)
        {
            var patterns = new List<ModulePattern>();
            var order = new List<int>();
            var indexes = new Dictionary<byte, int>();

            foreach (var number in orders)
            {
                // Also read when it is already known, for the state it leaves
                var (bpm, playedRows, notes) = ReadPattern(number);
                if (indexes.TryAdd(number, patterns.Count))
                {
                    patterns.Add(AssignTracks(bpm, playedRows, notes));
                }

                order.Add(indexes[number]);
            }

            return (patterns, order);
        }

        private (int Bpm, int PlayedRows, List<ChannelNote> Notes) ReadPattern(int index)
        {
            var notes = new List<ChannelNote>();
            var duration = 0.0;
            var rowCount = 0;

            foreach (var channel in _channels)
            {
                channel.Note = null;
            }

            for (var isBroken = false; rowCount < Pattern.RowCount && !isBroken; rowCount++)
            {
                var cells = Enumerable.Range(0, channelCount).Select(c => ReadCell(index, rowCount, c)).ToArray();

                // The tempo changes for the whole row, whatever the channel
                foreach (var cell in cells)
                {
                    if (cell is { Effect: 0xF, Parameter: > 0 })
                    {
                        if (cell.Parameter < 0x20) _speed = cell.Parameter;
                        else _tempo = cell.Parameter;
                    }

                    // Position jump, pattern break
                    isBroken |= cell.Effect is 0xB or 0xD;
                    HasIgnoredEffects |= IsIgnored(cell);
                }

                for (var c = 0; c < channelCount; c++)
                {
                    ReadNote(c, rowCount, cells[c], notes);
                }

                duration += 2500.0 * _speed / _tempo;
            }

            // At the end of the pattern, or where the next one starts
            foreach (var channel in _channels)
            {
                EndNote(channel, rowCount);
            }

            // Average: many songs alternate two speeds to make a swing
            var bpm = 60000 / (duration / rowCount * Pattern.RowsPerBeat);
            return (Math.Clamp((int)Math.Round(bpm), Pattern.MinBpm, Pattern.MaxBpm), rowCount, notes);
        }

        private Cell ReadCell(int pattern, int row, int channel)
        {
            var bytes = file.AsSpan(PatternsOffset + ((pattern * Pattern.RowCount + row) * channelCount + channel) * CellLength, CellLength);
            return new Cell(
                (bytes[0] & 0x0F) << 8 | bytes[1],
                bytes[0] & 0xF0 | bytes[2] >> 4,
                bytes[2] & 0x0F,
                bytes[3]);
        }

        private void ReadNote(int channelIndex, int row, Cell cell, List<ChannelNote> notes)
        {
            var channel = _channels[channelIndex];

            if (cell.Sample is > 0 and <= SampleCount)
            {
                channel.Sample = samples[cell.Sample - 1];
                channel.Volume = channel.Sample.Volume;
            }

            if (cell.Effect == 0xC)
            {
                channel.Volume = Math.Min(cell.Parameter, MaxVolume);
            }

            if (cell.Period > 0)
            {
                // A channel plays one note at a time
                EndNote(channel, row);

                var key = MiddleKey + (int)Math.Round(12 * Math.Log2((double)MiddlePeriod / cell.Period));
                if (channel.Volume > 0 && channel.Sample?.Audio.Length > 0 && key is >= 0 and <= 127)
                {
                    channel.Note = new ChannelNote(channelIndex, channel.Sample.Number,
                        new PatternNote { Row = row, Key = key, Velocity = GetVelocity(channel.Volume) });
                    notes.Add(channel.Note);
                }
            }
            else if (channel.Volume == 0)
            {
                EndNote(channel, row);
            }

            channel.Volume = Math.Clamp(channel.Volume + GetVolumeChange(cell), 0, MaxVolume);
            if (channel.Volume == 0 || cell is { Effect: 0xE, Parameter: >= 0xC0 and <= 0xCF })
            {
                // During the row
                EndNote(channel, row + 1);
            }
        }

        private static void EndNote(ChannelState channel, int row)
        {
            if (channel.Note is ChannelNote note)
            {
                note.Note.Length = Math.Max(1, row - note.Note.Row);
                channel.Note = null;
            }
        }

        private int GetVolumeChange(Cell cell)
        {
            var up = cell.Parameter >> 4;
            var down = cell.Parameter & 0x0F;

            return cell.Effect switch
            {
                // On each tick but the first one
                0x5 or 0x6 or 0xA => (up > 0 ? up : -down) * (_speed - 1),
                // Only once
                0xE when up == 0xA => down,
                0xE when up == 0xB => -down,
                _ => 0
            };
        }

        /// <summary>
        /// Inverse of the response to the velocity, in SampleList.razor.ts
        /// </summary>
        private static int GetVelocity(int volume)
            => Math.Max(1, (int)Math.Round(127 * Math.Sqrt((double)volume / MaxVolume)));

        private static bool IsIgnored(Cell cell) => cell.Effect switch
        {
            0x0 => cell.Parameter != 0,
            0xB or 0xC or 0xD or 0xF => false,
            0xE => cell.Parameter >> 4 != 0xC,
            _ => true
        };

        /// <summary>
        /// In the app, a track has only one sound: one for each sample of each channel.
        /// </summary>
        private ModulePattern AssignTracks(int bpm, int playedRows, List<ChannelNote> notes)
        {
            // A sound cannot play a key twice on the same row: keep the loudest one
            var tracks = notes
                .GroupBy(n => (n.Note.Row, n.Note.Key, n.Sample))
                .Select(g => g.MaxBy(n => n.Note.Velocity)!)
                .GroupBy(n => (n.Channel, n.Sample))
                .OrderByDescending(g => g.Count())
                .ToList();

            IgnoredNoteCount += tracks.Skip(Pattern.MaxColumns).Sum(g => g.Count());

            tracks = [.. tracks.Take(Pattern.MaxColumns).OrderBy(g => g.Key)];
            return new ModulePattern(
                bpm,
                playedRows,
                [.. tracks.Select(g => g.Key.Sample)],
                [.. tracks.SelectMany((g, column) => g.Select(n => n.Note with { Column = column }))]);
        }

        private sealed class ChannelState
        {
            public ModuleSample? Sample { get; set; }
            public int Volume { get; set; }
            public ChannelNote? Note { get; set; }
        }

        private record ChannelNote(int Channel, int Sample, PatternNote Note);

        private readonly record struct Cell(int Period, int Sample, int Effect, int Parameter);
    }
}
