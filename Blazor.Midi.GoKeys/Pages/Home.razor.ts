let midiAccess = null;
let output = null;
const instrumentName = ['go:keys', 'roland', 'bluetooth'];
let dotNetHelper = null;

export function setOnStateChangeCallback(dotnetRef) {
    dotNetHelper = dotnetRef;
}

export async function connectMIDI() {
    if (!navigator.requestMIDIAccess) {
        alert('Web MIDI API not supported in this browser.');
        return false;
    }

    midiAccess = await navigator.requestMIDIAccess();


    if (midiAccess) {
        midiAccess.onstatechange = (event) => {
            const eventPort = event?.port;
            if (eventPort) {
                console.log(eventPort.name, eventPort.manufacturer, eventPort.state);
                if (dotNetHelper) {
                    dotNetHelper.invokeMethodAsync('OnMidiStateChanged', eventPort.state, eventPort.name || 'Unknown Device');
                }
                if (output && eventPort.id === output.id && eventPort.state === 'disconnected') {
                    output = null;
                    stopTransport();
                    console.log('🎹 Active MIDI output was disconnected');
                }
            }
        };

        // Keeping track of MIDI inputs
        midiAccess.inputs.forEach((input) => {
            console.log('🎹 Listening to MIDI input:', input.name);
            input.onmidimessage = (message) => {
                manageMIDIMessage(message);
            };
        });

        listenPianoKeys();
    }
    midiAccess.outputs.forEach((out) => {
        console.info('🎹 output', out && out.name);
        const outName = out?.name;
        if (outName && instrumentName.some(name => outName.toLowerCase().includes(name))) {
            output = out;
        }
    });
    if (!output) {
        alert(`Not found any of: ${instrumentName.join(', ')}.`);
        return false;
    }
    return true;
}

// Demo mode: fake a connected keyboard, outgoing messages are only logged
export function connectSimulatedMIDI() {
    output = {
        id: 'simulated',
        name: 'GO:KEYS (demo)',
        // Log when the message is due, as a real output would send it
        send: (data: number[], timestamp: number = 0) => setTimeout(
            () => console.log('🎹 [demo] send', data.map(b => b.toString(16).padStart(2, '0')).join(' ')),
            Math.max(0, timestamp - performance.now())),
        close: async () => { }
    };
    listenPianoKeys();
    return true;
}

// The handler reference is stable, so reconnecting does not register it twice
function listenPianoKeys() {
    // A single event for a touch, unlike touchstart + mousedown
    document.addEventListener('pointerdown', handlePianoKeyInteraction);
}

function handlePianoKeyInteraction(event: Event) {
    const target = event.target as HTMLElement;
    if (target && target.classList.contains('piano-key')) {
        const note = target.dataset?.note;
        if (note && output) {
            console.log(`🎹 Piano key ${event.type}: ${note}`);
            const midiNote = noteNameToMidi(note, 4);
            const velocity = 100;
            const duration = 1000;
            playNote(midiNote, velocity, duration);

            // Handled as if it was played on the physical keyboard
            const now = performance.now();
            handleNoteOn(midiNote, velocity, now);
            handleNoteOff(midiNote, now + duration);
        }
    }
}

export async function disconnectMIDI() {
    try {
        if (stopTransport()) {
            // The last messages were sent in advance: let them go
            await new Promise(resolve => setTimeout(resolve, LOOKAHEAD_MS + 50));
        }
        if (output) {
            await output.close();
            output = null;
            console.log('🎹 MIDI output disconnected');
        }
        if (midiAccess) {
            midiAccess.inputs.forEach((input) => {
                input.close();
            });
            midiAccess.outputs.forEach((output) => {
                output.close();
            });
            midiAccess.onstatechange = null;
            midiAccess = null;
            console.log('🎹 MIDI access disconnected');
        }
        return false;
    }
    catch (error) {
        console.error('🎹 Error disconnecting MIDI:', error);
        return true;
    }
}

export function sendProgramChange(channel, msb, lsb, pc, playPreview = true) {
    if (!output)
        return;

    console.log(`🎹 PC to channel ${channel}: MSB=${msb}, LSB=${lsb}, PC=${pc}`);

    const ch = Math.max(1, Math.min(channel, 16)) - 1;
    const msbVal = Math.max(0, Math.min(msb, 127));
    const lsbVal = Math.max(0, Math.min(lsb, 127));
    const pcVal = Math.max(1, Math.min(pc, 128)) - 1;

    output.send([0xB0 | ch, 0x00, msbVal]);
    output.send([0xB0 | ch, 0x20, lsbVal]);
    output.send([0xC0 | ch, pcVal]);

    if (!playPreview)
        return;

    //Play sample :
    //0x90 + 3 pour le canal 4
    const notes = [48, 55, 60]; // DO SOL DO
    const velocity = 40; // Volume (velocity) between 0 and 127
    const duration = 40;

    //// Send "Note On" messages for all three notes
    //notes.forEach((note) => {
    //    const noteOnMessage = [0x93, note, velocity]; // Channel 1, note, velocity
    //    output.send(noteOnMessage);
    //});

    //// Stop the notes after 1 second with "Note Off" messages
    //setTimeout(() => {
    //    notes.forEach((note) => {
    //        const noteOffMessage = [0x83, note, 0]; // Channel 1, note, velocity 0
    //        output.send(noteOffMessage);
    //    });
    //}, duration);

    const playNote = (note, delay) => {
        setTimeout(() => {

            output.send([0x93, note, velocity]);

            setTimeout(() => {
                output.send([0x83, note, 0]);
            }, duration);
        }, delay);
    };

    // Jouer les notes successivement avec des délais
    notes.forEach((note, index) => {
        playNote(note, index * (duration + 100)); // Ajouter un délai entre les notes
    });
}

// Function to handle incoming MIDI messages
function manageMIDIMessage(message) {
    const [status, key, velocity] = message.data;

    // "Note On" event (key pressed). With a velocity of 0, it is a "Note Off"
    if (status >= 144 && status < 160 && velocity > 0) {
        console.log(`🎹 Key pressed: ${key}, Velocity: ${velocity}`);
        handleNoteOn(key, velocity, message.timeStamp);
    }
    // "Note Off" event (key released)
    else if (status >= 128 && status < 160) {
        console.log(`🎹 Key released: ${key}`);
        handleNoteOff(key, message.timeStamp);
    }
}

// Note played by the user: recorded, or given to the editor when no pattern is running
function handleNoteOn(key: number, velocity: number, time: number) {
    if (transport)
        transport.noteOn?.(key, velocity, time);
    else
        noteListener?.invokeMethod('OnNoteOn', key, velocity);
}

function handleNoteOff(key: number, time: number) {
    if (transport)
        transport.noteOff?.(key, time);
    else
        noteListener?.invokeMethod('OnNoteOff', key);
}

function sendNoteOn(key: number, velocity: number, time: number) {
    output?.send([0x93, key, velocity], time); // 0x93 = Note On, channel 4
}

function sendNoteOff(key: number, time: number) {
    output?.send([0x83, key, 0], time); // 0x83 = Note Off, channel 4
}

// startTime is a performance.now() timestamp: the browser schedules the messages itself, more precisely than setTimeout
function playNote(note = 60, velocity = 127, duration = 500, startTime = performance.now()) {

    // Exemple : vibrato rate légèrement augmenté sur le canal 4
    //output.send([0xB3, 0x4C, 0x50]); // 0x50 = 80 décimal > 0x40 → augmente le vibrato

    // example résonance :
    //output.send([0xB3, 0x47, 0x50]); // +16 au-dessus du neutre

    sendNoteOn(note, velocity, startTime);

    // Note off after `duration` milliseconds
    sendNoteOff(note, startTime + duration);
}

// Fonction pour convertir le nom de note en numéro MIDI
// Un suffixe donne le rang de l'octave sur le clavier affiché : 'C' = 1re octave, 'C2' = 2e octave
function noteNameToMidi(noteName: string, octave: number = 4): number {
    const noteMap: { [key: string]: number } = {
        'C': 0,
        'C#': 1,
        'D': 2,
        'D#': 3,
        'E': 4,
        'F': 5,
        'F#': 6,
        'G': 7,
        'G#': 8,
        'A': 9,
        'A#': 10,
        'B': 11
    };

    const [, name, rank] = noteName.toUpperCase().match(/^([A-G]#?)(\d*)$/) ?? [];
    const noteValue = noteMap[name];
    if (noteValue === undefined) {
        console.warn(`🎹 Note inconnue: ${noteName}`);
        return 60; // C4 par défaut
    }

    const octaveOffset = rank ? Number(rank) - 1 : 0;
    return (octave + octaveOffset + 1) * 12 + noteValue;
}

// ---------- Patterns: recording and playback ----------

// Also in Pattern.cs
const ROW_COUNT = 64;
const ROWS_PER_BEAT = 4;
const ROWS_PER_BAR = 16;

const TICK_MS = 25;
const LOOKAHEAD_MS = 100; // Messages are sent in advance, with a timestamp: the timer does not need to be precise
const START_DELAY_MS = 150;
const MAX_LATE_MS = 50; // After a slowdown (tab in the background), skip the late notes
const NOTE_GAP_MS = 2; // So that a key can be played again on the row where it is released

interface PatternNote { row: number; key: number; velocity: number; length: number; }
interface PatternEvent { offset: number; key: number; velocity: number; } // velocity 0 = note off

interface Transport {
    helper: any;
    timer: number;
    rowMs: number;
    start: number; // Time of row 0, base performance.now()
    lastRow: number | null;
    tick: (now: number) => void;
    stop: () => void;
    noteOn?: (key: number, velocity: number, time: number) => void; // Only when recording
    noteOff?: (key: number, time: number) => void;
}

let transport: Transport | null = null;
let isLooping = true;
let audioContext: AudioContext | null = null;
let noteListener = null; // Pattern editor

// null to stop listening
export function setNoteListener(helper) {
    noteListener = helper;
}

// Lets the user hear a modified note
export function previewNote(key: number, velocity: number) {
    if (!transport)
        playNote(key, velocity, 300);
}

export function setLoop(value: boolean) {
    isLooping = value;
}

export function startPlayback(helper, notes: PatternNote[], bpm: number, loop: boolean) {
    stopTransport();
    if (!output || notes.length === 0)
        return false;

    isLooping = loop;

    const rowMs = getRowDuration(bpm);
    const start = performance.now() + START_DELAY_MS;
    const events = getPatternEvents(notes, rowMs);
    const activeNotes = new Map<number, number>(); // key => time of the note on
    let passStart = start;
    let index = 0;

    const tick = (now: number) => {
        while (true) {
            if (index === events.length) {
                const passEnd = passStart + ROW_COUNT * rowMs;
                if (!isLooping) {
                    if (now >= passEnd)
                        stopTransport();
                    return;
                }
                passStart = passEnd;
                index = 0;
            }

            const event = events[index];
            const time = passStart + event.offset;
            if (time > now + LOOKAHEAD_MS)
                return;
            index++;

            if (event.velocity === 0) {
                if (activeNotes.delete(event.key))
                    sendNoteOff(event.key, time);
            }
            else if (time >= now - MAX_LATE_MS) {
                activeNotes.set(event.key, time);
                sendNoteOn(event.key, event.velocity, time);
            }
        }
    };

    // Only the notes of the pattern: "All Notes Off" would also stop those played by hand
    const stop = () => activeNotes.forEach((time, key) => sendNoteOff(key, Math.max(performance.now(), time + NOTE_GAP_MS)));

    runTransport({ helper, rowMs, start, tick, stop });
    return true;
}

export async function startRecording(helper, bpm: number) {
    stopTransport();
    if (!output)
        return false;

    audioContext ??= new AudioContext();
    // Without audio device, do not wait forever: record without the metronome
    await Promise.race([audioContext.resume(), new Promise(resolve => setTimeout(resolve, 500))]);

    // Disconnected in the meantime
    if (!output)
        return false;

    const rowMs = getRowDuration(bpm);
    const start = performance.now() + START_DELAY_MS + ROWS_PER_BAR * rowMs; // One bar of count-in
    const end = start + ROW_COUNT * rowMs;
    const heldNotes = new Map<number, { row: number, velocity: number, time: number }>();
    let nextBeat = -ROWS_PER_BAR;

    const tick = (now: number) => {
        while (nextBeat < ROW_COUNT && start + nextBeat * rowMs <= now + LOOKAHEAD_MS) {
            playClick(start + nextBeat * rowMs, nextBeat % ROWS_PER_BAR === 0);
            nextBeat += ROWS_PER_BEAT;
        }
        if (now >= end)
            stopTransport();
    };

    const noteOff = (key: number, time: number) => {
        const note = heldNotes.get(key);
        if (!note)
            return;
        heldNotes.delete(key);

        const length = Math.round((time - note.time) / rowMs);
        helper.invokeMethod('OnNoteRecorded', {
            row: note.row,
            key,
            velocity: note.velocity,
            length: Math.max(1, Math.min(length, ROW_COUNT - note.row))
        });
    };

    const noteOn = (key: number, velocity: number, time: number) => {
        noteOff(key, time);

        const row = Math.round((time - start) / rowMs);
        if (row >= 0 && row < ROW_COUNT)
            heldNotes.set(key, { row, velocity, time });
    };

    const stop = () => {
        const time = Math.min(performance.now(), end);
        [...heldNotes.keys()].forEach(key => noteOff(key, time));
    };

    runTransport({ helper, rowMs, start, tick, stop, noteOn, noteOff });
    return true;
}

// Returns false if nothing was running
export function stopTransport() {
    if (!transport)
        return false;

    const stopped = transport;
    transport = null;
    clearInterval(stopped.timer);
    stopped.stop();
    stopped.helper.invokeMethod('OnStopped');
    return true;
}

function runTransport(options: Omit<Transport, 'timer' | 'lastRow'>) {
    const current: Transport = { ...options, lastRow: null, timer: 0 };
    const tick = () => {
        const now = performance.now();
        current.tick(now);
        if (transport === current)
            notifyRow(current, now);
    };
    transport = current;
    current.timer = setInterval(tick, TICK_MS);
    tick();
}

function notifyRow(current: Transport, now: number) {
    let row = Math.floor((now - current.start) / current.rowMs);
    if (row >= 0)
        row %= ROW_COUNT;
    else if (!current.noteOn || row < -ROWS_PER_BAR)
        return; // Start delay: only a recording has a count-in

    if (row !== current.lastRow) {
        current.lastRow = row;
        current.helper.invokeMethod('OnRow', row);
    }
}

function getRowDuration(bpm: number) {
    return 60000 / bpm / ROWS_PER_BEAT;
}

// A note ends at the latest when its key is played again, or at the end of the pattern
function getPatternEvents(notes: PatternNote[], rowMs: number): PatternEvent[] {
    return notes
        .flatMap(note => {
            const nextRows = notes.filter(n => n.key === note.key && n.row > note.row).map(n => n.row);
            const endRow = Math.min(note.row + note.length, ROW_COUNT, ...nextRows);
            return [
                { offset: note.row * rowMs, key: note.key, velocity: note.velocity },
                { offset: endRow * rowMs - NOTE_GAP_MS, key: note.key, velocity: 0 }
            ];
        })
        .sort((a, b) => a.offset - b.offset);
}

// Played by the computer: the keyboard would use the current tone. time is a performance.now() timestamp
function playClick(time: number, isAccent: boolean) {
    const latency = audioContext.outputLatency || audioContext.baseLatency || 0;
    const delay = (time - performance.now()) / 1000 - latency;
    const startTime = audioContext.currentTime + Math.max(0, delay);

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = isAccent ? 1600 : 1000;
    gain.gain.setValueAtTime(0.3, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.05);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + 0.05);
}

// Do not leave notes playing on the keyboard when the page is closed
window.addEventListener('pagehide', () => stopTransport());
