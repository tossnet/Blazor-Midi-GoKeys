# User guide: Roland GO:KEYS 3/5 web app

This guide explains how to use [Midi Go:Keys](https://tossnet.github.io/Blazor-Midi-GoKeys/), a free web app for the Roland GO:KEYS 3 and GO:KEYS 5. With it you can choose tones, record and edit patterns, play your own samples and record the sound of your keyboard, all from your browser.

**Contents**

- [Before you start](#before-you-start)
- [Connect your GO:KEYS](#connect-your-gokeys)
- [Try it without a keyboard](#try-it-without-a-keyboard)
- [The screen](#the-screen)
- [Choose a tone (f1)](#choose-a-tone-f1)
- [Record and edit patterns (f2)](#record-and-edit-patterns-f2)
- [Chain patterns into a song](#chain-patterns-into-a-song)
- [Keep your favorite tones in lists (f3)](#keep-your-favorite-tones-in-lists-f3)
- [Record the sound of your keyboard (samples)](#record-the-sound-of-your-keyboard-samples)
- [Play your own samples](#play-your-own-samples)
- [Colors and backup (f4)](#colors-and-backup-f4)
- [Troubleshooting](#troubleshooting)
- [Known limits](#known-limits)

## Before you start

You need:

- a Roland GO:KEYS 3 or GO:KEYS 5 (or none at all, with the [demo mode](#try-it-without-a-keyboard)),
- a USB cable for the **USB COMPUTER** port of the keyboard (USB Type-C), or a Bluetooth MIDI connection,
- a browser that can talk to MIDI instruments:

| Browser | Works with a keyboard? |
| --- | --- |
| Chrome, Edge, Opera on a computer | Yes |
| Chrome, Samsung Internet on Android | Yes |
| Firefox on a computer (version 108 or later) | Yes, after you accept the add-on it offers to install |
| Firefox on Android | No |
| Safari on Mac, and any browser on iPhone or iPad | No |

There is nothing to install and no account to create. Your settings, patterns and samples stay in your browser.

## Connect your GO:KEYS

1. Turn the keyboard on and connect it to your computer with the USB cable. For Bluetooth, pair it first in the settings of your computer or phone.
2. Open [the app](https://tossnet.github.io/Blazor-Midi-GoKeys/).
3. Press the power button, at the top left.
4. The first time, the browser asks if the site may use your MIDI devices: accept.

The name of the keyboard, followed by "connected", appears at the top of the LCD screen. Press the power button again to disconnect.

USB is the simplest choice: it carries both the notes and the sound of the keyboard, which you need to [record the sound](#record-the-sound-of-your-keyboard-samples).

## Try it without a keyboard

Press **demo**, below the power button. The app behaves as if a GO:KEYS were connected, and the on-screen piano replaces its keys.

You will not hear any GO:KEYS tone, because the sounds are made by the keyboard itself. The metronome and your [samples](#play-your-own-samples) are played by the computer, so you do hear them.

Press **demo** again to leave the demo.

## The screen

![The app with its LCD screen, the f1 to f4 buttons, a pattern of 64 rows and the on-screen piano](images/tracker.png)

| Button | What it does |
| --- | --- |
| Power | Connects or disconnects the keyboard |
| **demo** | Starts or stops the demo mode |
| **f1** (Tones) | Shows the tones of the GO:KEYS |
| **f2** (Tracker) | Shows the patterns |
| **f3** (Presets) | Shows your tone lists in place of the piano; press again to get the piano back |
| **f4** (Setting) | Colors and backup |
| **song** | Shows your songs in place of the piano; press again to get the piano back |
| **samples** | Records the sound of the keyboard and manages your samples |

You can play the on-screen piano with the mouse, or with several fingers on a touch screen. A note lasts as long as you hold the key.

The piano has the same 61 keys as the GO:KEYS. If they do not all fit on your screen, slide the bar above the piano to reach the other octaves.

## Choose a tone (f1)

![List of piano tones, with a search box and buttons for the most common categories](images/tones.png)

There are more than 1,200 tones. To find one:

- type a part of its name in the search box,
- or press a category button, such as **piano**, **strings** or **drums**,
- or choose one of all the categories in the list below the buttons.

Click a tone to select it: the keyboard switches to it and plays a short preview. The **+** next to a tone adds it to your current [tone list](#keep-your-favorite-tones-in-lists-f3).

## Record and edit patterns (f2)

A pattern is a short piece of music: up to 4 bars of 4/4, shown as a grid of 64 rows. Time goes from top to bottom, with 4 rows for each beat. The highlighted bar in the middle never moves: the pattern scrolls behind it, as in ProTracker. Each column is a track, which plays one note at a time.

### Record

1. Choose a tone with **f1**, then press **f2**.
2. Set the speed in **BPM**, from 40 to 300.
3. Press **record**. You hear one bar of metronome to get ready.
4. Play. The notes appear in the grid, aligned to the nearest row.

The recording stops by itself at the end of the pattern; press **stop** to end it sooner. If you have no pattern yet, the app creates "Pattern 1".

The app records the sound of the selected track: the GO:KEYS, unless you chose a [sample](#play-your-own-samples) for it. Recording again replaces the notes of this sound, after asking you. If you play nothing, the old notes are kept. The tracks that use another sound are not changed: you hear them while you record.

### Play

Press **play**, then **stop**. With **loop** on, the pattern starts again until you stop it. It keeps playing when you open another panel, so you can play along with it.

Each track has a VU meter above the highlighted bar, as in ProTracker: it jumps to the volume of each note, then falls.

![The grid while a pattern plays, with green to yellow VU meters above the highlighted bar](images/vu-meters.png)

If you chose the tone in the app before recording, it comes back when you play the pattern.

### Read the grid

Each cell shows a note and its volume, for example `C-6 60`:

- `C-6` is the note. Middle C is written `C-6` here; other software calls it C4 or C3.
- `60` is the volume, from `01` to `7F`. It is written in hexadecimal, as in classic trackers. The editor on the right shows the same volume as a normal number, from 1 to 127.

`--- --` is an empty cell.

### Edit the notes

Click a cell, or move with the arrow keys and Page Up / Page Down: ↑ and ↓ scroll the pattern, ← and → change the track. The mouse wheel, or a finger on a touch screen, also scrolls the pattern. On the right, you can then change:

- **Sound**: what plays the whole track, the GO:KEYS or one of your [samples](#play-your-own-samples),
- **Note**: up or down by a semitone (±1) or an octave (±12),
- **Volume**: from 1 to 127,
- **Length**: how many rows the note lasts.

To write notes one by one, without any tempo, press **edit** and play: the note goes in the selected cell, and the cursor moves down. Hold several keys to write a chord on neighboring tracks. Press **edit** again when you are done.

#### Play with the computer keyboard

Press **keys** to turn your computer keyboard into a piano, as in ProTracker. Two rows of keys play two octaves, with the black keys just above the white ones:

| | C | C# | D | D# | E | F | F# | G | G# | A | A# | B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| High octave (QWERTY) | Q | 2 | W | 3 | E | R | 5 | T | 6 | Y | 7 | U |
| Low octave (QWERTY) | Z | S | X | D | C | V | G | B | H | N | J | M |
| High octave (AZERTY) | A | é | Z | " | E | R | ( | T | - | Y | è | U |
| Low octave (AZERTY) | W | S | X | D | C | V | G | B | H | N | J | , |

Each row goes on to the right, up to the next E. Only the position of the keys matters, so other layouts work too.

These keys do the same as the on-screen piano: they play the sound of the selected track, and write the notes only when **edit** is on. You can also use them with **record**. Change the **Octave** to play lower or higher: the note shown is the first one of the low octave.

The keys play nothing while you are in a field or a list, such as **BPM** or **Sound**: click the grid first.

#### Shortcuts

| Button | Keyboard | What it does |
| --- | --- | --- |
| **undo** | Ctrl+Z | Cancels the last change, recordings included (up to 100 changes) |
| **erase** | Delete or Backspace | Erases the selected note |
| **clear** | | Erases all the notes of the track |

An empty track is always added on the right, up to 16 tracks.

### Make a shorter pattern

**Rows** sets where the pattern ends: 64 for 4 bars, 48 for 3 bars, 32 for 2 bars, and so on. The rows after the end are dimmed. Their notes are kept but not played, and come back if you increase **Rows** again.

### Manage your patterns

Use **new**, **rename** and **delete**, and the list on the left to switch from one pattern to another. Every change is saved automatically.

## Chain patterns into a song

![The song Enigma under the tracker, with the pattern being played highlighted, and the buttons import, export, midi and wav](images/song.png)

1. Press **song**, then **new**, and give the song a name.
2. In the tracker (**f2**), choose a pattern in the list on the left, then press **add** in the song. You can add the same pattern several times.
3. Use ▲ and ▼ to change the order, and × to remove a pattern from the song. The pattern itself is not deleted.

Press **play** next to the song to play it all. Each pattern keeps its own **BPM** and number of **Rows**. The tracker follows the song, and the GO:KEYS takes the tone of each pattern, if you chose one in the app before recording it.

Click a pattern to show it in the tracker: the song will start from there. With **loop** on, in the tracker, the song goes back to the first pattern when it ends.

The **play** button of the tracker still plays only the pattern you see.

### Delete a song

Press **delete** in the song panel. A second question asks whether to delete its patterns too:

- **OK** deletes the patterns of the song that none of your other songs uses. With a song imported from a module, it deletes all the patterns of the module and their samples.
- **Cancel** deletes only the song: its patterns stay in the tracker.

### Share a song with someone else

Press **export** in the song panel to download the song as a `.gksong` file. It contains everything needed to play it on another computer: the song, all its patterns with their **BPM**, **Rows** and tones, and the samples they use, with their exact sound and loops.

Send this file as you like, by email or on a USB stick. The other person opens the app, presses **import** in the song panel and chooses the file. The song, its patterns and its samples are added to theirs: nothing they already have is replaced. When a name is already used, the imported song, pattern or sample gets a number, for example `Intro (2)`.

The tones of the GO:KEYS are not in the file, only their numbers: the other person needs a GO:KEYS 3 or 5 too, to hear them.

### Export to a MIDI file

Press **midi** in the song panel to download the whole song as a `.mid` file, to open in music software such as a DAW or a notation editor. To export a single pattern, put it alone in a song.

The patterns follow one another in the order of the song, each with its own **BPM** and number of **Rows**, and the GO:KEYS track takes the tone of each pattern. Each sound has its own track in the file. The notes played by your samples are included, but not the sound of the samples.

### Export to an audio file (WAV)

Press **wav** in the song panel to download the whole song as a `.wav` file (stereo, 24-bit), to listen to it anywhere or to share it. It is played once from the first pattern, without loop.

Your computer can make the sound of your samples, but not the sound of the GO:KEYS. So it depends on what plays in the song:

- **Only samples**, as in a song imported from an [Amiga module](#import-an-amiga-module): the file is ready in a few seconds, and you hear nothing.
- **The GO:KEYS plays too**: the app asks first, then plays the song once while it records the keyboard from its audio input, as in the [samples panel](#record-the-sound-of-your-keyboard-samples). The file is downloaded 2 seconds after the end, so that the last notes can fade out. The samples are added to the recording at their exact place.

Before you record the GO:KEYS:

1. Connect it with the USB cable: the app records its sound through the cable, like a microphone. Bluetooth carries only the notes.
2. Open the **samples** panel once to check the **Audio input** and the level. The song uses the same input.
3. Do not play over the song: everything the keyboard plays is in the file.

Press **stop** to cancel: no file is made.

> [!NOTE]
> Choose the audio input of the GO:KEYS, not a microphone. A microphone would also record your samples from the speakers, and they would be heard twice.

### Import an Amiga module

In the song panel, press **import** and choose a `.mod` file, the format of ProTracker. The app adds:

- one pattern for each pattern of the song, named after the module: `title 01`, `title 02`...
- a [song](#chain-patterns-into-a-song) that plays them in the right order,
- the samples they use, with their loops. You also find them in the **samples** panel.

In a module, a channel can change its sample at any time. Here a track has only one sound, so a channel with three samples becomes three tracks.

You can then edit the patterns like your own. Select a track and choose GO:KEYS under **Sound**, for example, to play the bass line of the module with a tone of your keyboard.

The first time you open the app, it imports an example module by itself: the song **Enigma**, from the Amiga demo of the same name (released on 30 March 1991, 1st in the Anarchy Easter Conference 1991 Amiga demo competition). Press **play** in the song panel to hear it. Once deleted, it does not come back.

To remove a module, [delete its song](#delete-a-song) and answer OK to the second question: the app deletes all the patterns of the module at once, with its samples that no other pattern uses. The samples you recorded yourself are kept.

The music will not be exactly the one of the Amiga:

- The volumes, the tempo and the cut notes are kept, but not the other effects, such as slides, vibrato and arpeggios.
- A note that goes on in the next pattern stops at the end of its own pattern.

The app reads modules with 31 samples and 4, 6 or 8 channels. The first modules, with 15 samples, and the compressed files are not supported.

> [!NOTE]
> A module and its samples belong to their authors, even when the download is free. Ask for their permission before you publish music made with them.

## Keep your favorite tones in lists (f3)

![A tone list named Live set, with the current tone highlighted](images/tone-lists.png)

Prepare the tones of a song or a concert, then go through them while you play:

1. Press **f3**, then **new**, and give the list a name.
2. Press **f1** and click the **+** next to each tone you want.
3. Use ▲ and ▼ to change the order, and × to remove a tone.

Click a tone, or press **prev** and **next**, to switch to it. There is no preview here, so nothing is heard by mistake on stage.

Press **f3** again to go back to the piano.

## Record the sound of your keyboard (samples)

![The samples panel with a level meter, the waveform of a recording and two samples](images/audio.png)

1. Connect the keyboard with the USB cable, or plug its audio output into your computer.
2. Press **samples**, and allow the browser to use the microphone: this is how browsers name every audio input.
3. Check the **Audio input**. The app selects the GO:KEYS if it finds it.
4. Play your loudest notes. The level must stay below the red zone. If the red light comes on, lower the volume, then click the meter to turn the light off.
5. Press **record**, play, then press **stop**.

Press **play** to listen, and **download** to save the recording as a WAV file (stereo, 24-bit).

> [!IMPORTANT]
> The app keeps only one recording, up to 10 minutes long, and loses it when you close the page. Download it if you want to keep it.

## Play your own samples

The GO:KEYS plays only one tone at a time from the app. With samples, your computer plays the other sounds: for example a bass and a lead over a piano.

### Create a sample

1. In the **samples** panel, record a single note.
2. Press **add** and give it a name.

The app removes the silence at both ends and adjusts the volume. A sample lasts 30 seconds at most.

Under **Samples** you can listen to it (▶), rename it (✎), delete it (×) and set its volume. Check its **Note** too: it must be the note you recorded, or the sample will play out of tune. If the keyboard was connected while you recorded, it is already set.

### Loop a sample

A sample stops at its end, even if you hold the note. To hold it as long as you want, press **loop** under the sample: a part of the sound is then repeated until the note ends. The two sliders set the start and the end of this part.

Choose a part where the sound is steady, after the attack. The app moves the loop slightly to avoid clicks. Press ▶ to listen to the result for 3 seconds.

### Use it in a pattern

1. Press **f2** and select an empty track.
2. Choose your sample under **Sound**.
3. Write notes with **edit**, or press **record** to play along with the other tracks.

While the tracker is open, the on-screen piano plays the sound of the selected track. You can try a sample this way without pressing **edit**, and even without a keyboard connected.

If you hear the samples too early or too late compared with the GO:KEYS, change **Sample delay**. Increase it when the samples come first.

> [!TIP]
> When you play a sample from the GO:KEYS, you also hear the tone of the keyboard. Use the on-screen piano to hear only the sample.

## Colors and backup (f4)

![The settings panel with five colors and the configuration buttons](images/settings.png)

Choose the color that matches your GO:KEYS: blue, cyan, black, red or white.

Your color, tone lists, patterns and songs are saved in this browser only. Press **download** to save them in a file. To get them back, or to use them on another device, press **load** and choose the file: it replaces what you have now.

The samples are not in this file. To move a song with its samples, [export it](#share-a-song-with-someone-else) from the song panel.

## Troubleshooting

**The keyboard does not connect.**
Check that it is on and that the cable can carry data, as some cables only charge. Close other music software that may be using the keyboard, reload the page and press the power button again. Check your browser in [the table above](#before-you-start).

**I refused the permission by mistake.**
Click the icon to the left of the address in your browser, allow MIDI devices (or the microphone for the samples panel), then reload the page.

**The app says "connected", but I hear nothing.**
The GO:KEYS tones come from the keyboard, not from the computer. Check its volume and headphones. In demo mode these tones are always silent.

**The GO:KEYS is not in the list of audio inputs.**
Bluetooth MIDI carries the notes, not the sound. Use the USB cable, or an audio cable into your computer. Then open another panel and press **samples** again.

**A pattern plays with the wrong tone.**
The app only knows the tones you choose in the app, not those you choose on the keyboard. Choose the tone with **f1** before you record.

**The pattern stutters.**
Browsers slow down the tabs you cannot see. Keep the app visible while it plays.

**A track says "Missing sample" and is silent.**
The sample was deleted, or was made in another browser. Choose another sound for the track.

**My patterns are gone.**
They are erased when you clear the data of your browser. Make a [backup](#colors-and-backup-f4) from time to time.

Still stuck? [Open an issue](https://github.com/tossnet/Blazor-Midi-GoKeys/issues) with your keyboard model, your browser and what you see on the screen.

## Known limits

- A pattern lasts 4 bars of 4/4 at most.
- All the GO:KEYS tracks of a pattern share the same tone. Use samples for the other sounds.
- The app cannot follow or set the tempo of the styles of the keyboard.
- Only notes and their volume are recorded, not the pedal or the pitch bend.
- A sample can only go to another browser inside a [song file](#share-a-song-with-someone-else). WAV or MIDI files cannot be imported, only song files and [Amiga modules](#import-an-amiga-module).
- The tones of the GO:KEYS can only be in a [WAV file](#export-to-an-audio-file-wav) if they are recorded from the keyboard, in real time.

Midi Go:Keys is an independent project, not affiliated with or endorsed by Roland Corporation.
