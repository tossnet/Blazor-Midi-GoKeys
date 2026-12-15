# Midi Tracker for Go:Keys: a web app for the Roland GO:KEYS 3 and GO:KEYS 5

**Midi Tracker for Go:Keys** is a free web app that controls a **Roland GO:KEYS 3** or **GO:KEYS 5** keyboard from your browser, over USB or Bluetooth MIDI. Browse its 1,200+ tones, record and edit patterns in a tracker, chain them into songs, play your own samples, and export your music as MIDI or WAV files. There is nothing to install.

### [▶ Open the app](https://tossnet.github.io/Blazor-Midi-GoKeys/) · [📖 User guide](docs/user-guide.md)

[![Midi Go:Keys showing a pattern with piano, bass and pluck tracks in its tracker, under a blue LCD screen](docs/images/tracker.png)](https://tossnet.github.io/Blazor-Midi-GoKeys/)

## Features

- 🎹 **Tone browser**: find any of the 1,200+ GO:KEYS tones by name or category, and hear it in one click
- ⏺️ **Pattern recorder**: play on your keyboard, see your notes in a tracker grid, and loop them with ProTracker-style VU meters
- 🎶 **Songs**: chain your patterns, each with its own tempo and GO:KEYS tone
- ✏️ **Note editor**: change the pitch, volume and length of each note, with undo
- ⌨️ **Computer keyboard as a piano**: enter notes with two rows of keys, as in ProTracker
- 🎚️ **Sampler**: turn a recorded note into a sample and loop it, and play it on up to 16 tracks, along with the GO:KEYS
- 📤 **Song sharing**: export a song with its patterns and samples in one file, that someone else imports on their computer
- 💾 **Amiga module import**: open a `.mod` file as a song, with its patterns and samples, and play its tracks with your GO:KEYS. The example module *Enigma* is already there at first launch
- 🎼 **MIDI export**: download a whole song as a `.mid` file for your music software
- 🔊 **WAV export**: download a whole song as an audio file. The samples are rendered at once; the GO:KEYS is recorded from its USB audio while the song plays
- 🎙️ **Audio recorder**: record the sound of your keyboard as a 24-bit WAV file
- ⭐ **Tone lists**: prepare the tones of a song and switch between them while you play
- 🎨 **Five colors** to match your GO:KEYS

Everything runs in your browser: no account, no server, and your music stays on your device.

## Quick start

1. Connect your GO:KEYS to your computer with a USB cable.
2. Open [the app](https://tossnet.github.io/Blazor-Midi-GoKeys/) in Chrome, Edge or Opera.
3. Press the power button at the top left, and allow the use of MIDI devices.

No keyboard at hand? Press **demo** to look around. The [user guide](docs/user-guide.md) explains the rest.

## Compatible browsers

| Browser | Support |
| --- | --- |
| Chrome, Edge, Opera (computer) | ✅ |
| Chrome, Samsung Internet (Android) | ✅ |
| Firefox 108+ (computer) | ✅ after accepting the add-on it offers |
| Firefox (Android), Safari, any browser on iPhone and iPad | ❌ no Web MIDI |

## For developers

The app is built with **Blazor WebAssembly** (.NET 10, C#) and TypeScript, without any backend. It is an example of:

- the [Web MIDI API](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API) in Blazor, with timestamped messages for a steady tempo,
- audio recording with an AudioWorklet, and sample playback with the Web Audio API,
- synchronous JavaScript interop and dynamic components.

To run it you need the [.NET 10 SDK](https://dotnet.microsoft.com/download):

```bash
git clone https://github.com/tossnet/Blazor-Midi-GoKeys.git
cd Blazor-Midi-GoKeys
dotnet run --project Blazor.Midi.GoKeys --launch-profile http
```

Then open http://localhost:5064. In demo mode, the outgoing MIDI messages are written to the browser console.

Bug reports and ideas are welcome in the [issues](https://github.com/tossnet/Blazor-Midi-GoKeys/issues).

## Inspiration

This project was inspired by the excellent work of [pianosnake/roland-go-keys](https://github.com/pianosnake/roland-go-keys).

## Example module

The app comes with `Enigma.mod`, the music of the Amiga demo *Enigma*: released on 30 March 1991, 1st in the Anarchy Easter Conference 1991 Amiga demo competition. The module belongs to its authors and is not covered by the license below.

## License

The source code is available for **non-commercial use** under the [Creative Commons Attribution-NonCommercial 4.0 International License](https://creativecommons.org/licenses/by-nc/4.0/) (CC BY-NC 4.0). You may share and adapt it if you give proper credit. See the [LICENSE](./LICENSE) file.

## Disclaimer

This independent project is **not affiliated with or endorsed by Roland Corporation**. "Roland" and "GO:KEYS" are trademarks of Roland Corporation.
