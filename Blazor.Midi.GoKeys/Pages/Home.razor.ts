import {
    getAudioContext, getAudioLatency, getLiveTime, getSyncedTime, previewSample, resumeAudio, startSample, stopSamples, syncClock, type Voice
} from './Panels/SampleList.razor.js';

let midiAccess = null;
let output = null;
const instrumentName = ['go:keys', 'roland', 'bluetooth'];
let dotNetHelper = null;

export function setOnStateChangeCallback(dotnetRef) {
    dotNetHelper = dotnetRef;
    listenPianoKeys(); // Even without keyboard, the piano can play the samples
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
    return true;
}

// ---------- On-screen piano ----------

interface PianoPress { element: HTMLElement | null; key: number; sampleId: string | null; }

// One per finger (pointerId) or per key of the computer (code)
const pianoPresses = new Map<number | string, PianoPress>();
let pianoSampleId: string | null = null;

// Sample played by the piano, null for the GO:KEYS
export function setPianoSample(sampleId: string | null) {
    pianoSampleId = sampleId;
}

// The handler references are stable, so they are not registered twice
function listenPianoKeys() {
    // A single event for a touch, unlike touchstart + mousedown
    document.addEventListener('pointerdown', pressPianoKey);
    document.addEventListener('pointerup', releasePianoKey);
    document.addEventListener('pointercancel', releasePianoKey);

    document.addEventListener('keydown', pressComputerKey);
    document.addEventListener('keyup', releaseComputerKey);
    // Another window would receive the release of the keys
    window.addEventListener('blur', releaseComputerKeys);
}

function pressPianoKey(event: PointerEvent) {
    const element = event.target as HTMLElement;
    if (event.button !== 0 || !element?.classList?.contains('piano-key'))
        return;

    // To know when the mouse is released, even outside the window
    if (pressKey(event.pointerId, Number(element.dataset.note), element))
        element.setPointerCapture(event.pointerId);
}

function releasePianoKey({ pointerId }: { pointerId: number }) {
    releaseKey(pointerId);
}

// Returns false if there is nothing to play the note
function pressKey(id: number | string, key: number, element: HTMLElement | null) {
    // The sound being recorded does not change, even if the tracker is closed
    const sampleId = (transport?.noteOn ? transport.sampleId : pianoSampleId) ?? null;
    if (!sampleId && !output)
        return false;

    releaseKey(id);
    element?.classList.add('pressed');

    const velocity = 100;
    const now = performance.now();
    pianoPresses.set(id, { element, key, sampleId });

    // With a sample, the GO:KEYS would be heard at the same time
    if (!sampleId)
        sendNoteOn(key, velocity, now);

    // Then handled as if it was played on the physical keyboard
    handleNoteOn(key, velocity, now, sampleId);
    return true;
}

function releaseKey(id: number | string) {
    const press = pianoPresses.get(id);
    if (!press)
        return;
    pianoPresses.delete(id);
    press.element?.classList.remove('pressed');

    const now = performance.now();
    if (!press.sampleId)
        sendNoteOff(press.key, now);
    handleNoteOff(press.key, now);
}

function releasePianoKeys() {
    [...pianoPresses.keys()].forEach(releaseKey);
}

// ---------- Computer keyboard, played as in ProTracker ----------

// Two rows of piano keys, one semitone apart. Physical positions, named after the US layout:
// KeyZ is W and KeyQ is A on a French keyboard
const lowerKeys = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
    'Comma', 'KeyL', 'Period', 'Semicolon', 'Slash'];
const upperKeys = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
    'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'];

// code => semitones above the first key
const computerKeys = new Map<string, number>([
    ...lowerKeys.map((code, index): [string, number] => [code, index]),
    ...upperKeys.map((code, index): [string, number] => [code, index + 12])
]);

let computerFirstKey: number | null = null;

// Note of the first key of the lower row, null to turn the computer keyboard off
export function setComputerKeys(firstKey: number | null) {
    computerFirstKey = firstKey;
    if (firstKey === null)
        releaseComputerKeys();
}

function pressComputerKey(event: KeyboardEvent) {
    const semitones = computerKeys.get(event.code);
    if (computerFirstKey === null || semitones === undefined || event.ctrlKey || event.altKey || event.metaKey
        || (event.target as HTMLElement).closest?.('input:not([type=range]), select, textarea'))
        return;

    // Quick search of Firefox
    event.preventDefault();

    // The two rows overlap: the note can already be held with another key
    const key = computerFirstKey + semitones;
    if (event.repeat || [...pianoPresses.values()].some(press => press.key === key))
        return;

    // The piano can be hidden by the tone lists
    pressKey(event.code, key, document.querySelector<HTMLElement>(`.keyboard-panel .piano-key[data-note="${key}"]`));
}

function releaseComputerKey(event: KeyboardEvent) {
    releaseKey(event.code);
}

function releaseComputerKeys() {
    [...pianoPresses.keys()].filter(id => typeof id === 'string').forEach(releaseKey);
}

export async function disconnectMIDI() {
    try {
        releasePianoKeys();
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
        handleNoteOn(key, velocity, message.timeStamp, getLiveSampleId());
    }
    // "Note Off" event (key released)
    else if (status >= 128 && status < 160) {
        console.log(`🎹 Key released: ${key}`);
        handleNoteOff(key, message.timeStamp);
    }
}

// Note played by the user: recorded, or given to the editor when no pattern is running
function handleNoteOn(key: number, velocity: number, time: number, sampleId: string | null) {
    firstKey ??= key;

    if (sampleId) {
        // Not resumeAudio(): the note would be late
        if (getAudioContext().state !== 'running')
            getAudioContext().resume();

        liveVoices.get(key)?.stop(0);
        const voice = startSample(sampleId, key, velocity, getLiveTime(time));
        if (voice)
            liveVoices.set(key, voice);
    }

    if (transport)
        transport.noteOn?.(key, velocity, time);
    else
        noteListener?.invokeMethod('OnNoteOn', key, velocity);
}

function handleNoteOff(key: number, time: number) {
    liveVoices.get(key)?.stop(getLiveTime(time));
    liveVoices.delete(key);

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

// ---------- Patterns: recording and playback ----------

// Also in Pattern.cs
const ROW_COUNT = 64;
const ROWS_PER_BEAT = 4;
const ROWS_PER_BAR = 16;

const TICK_MS = 25;
const LOOKAHEAD_MS = 100; // Messages are sent in advance, with a timestamp: the timer does not need to be precise
const SAMPLE_LOOKAHEAD_MS = 400; // Longer, for the latency of the audio output
const START_DELAY_MS = 150;
const MAX_LATE_MS = 50; // After a slowdown (tab in the background), skip the late notes
const NOTE_GAP_MS = 2; // So that a key can be played again on the row where it is released

// sampleId: null for a note played by the GO:KEYS
interface PatternNote { row: number; key: number; velocity: number; length: number; sampleId: string | null; }
interface PatternEvent { offset: number; note: PatternNote; isOn: boolean; }

// Plays the notes of a pattern, in advance
interface NoteQueue {
    tick: (now: number) => void;
    stop: () => void;
}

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
    sampleId?: string | null; // Sound being recorded
}

let transport: Transport | null = null;
let isLooping = true;
let sampleDelay = 0;
let noteListener = null; // Pattern editor
let editedSampleId: string | null = null;
let firstKey: number | null = null;
const liveVoices = new Map<number, Voice>(); // Samples played by the user: key => voice

// null to stop listening. With a sample, the notes are also played by the computer
export function setNoteListener(helper, sampleId: string | null) {
    noteListener = helper;
    editedSampleId = helper ? sampleId : null;
}

// First key pressed since the last reset: the note of a sample being recorded
export function getFirstKey() {
    return firstKey;
}

export function resetFirstKey() {
    firstKey = null;
}

// Sample to play with the keys of the GO:KEYS
function getLiveSampleId() {
    return (transport ? transport.sampleId : editedSampleId) ?? null;
}

// Lets the user hear a modified note
export function previewNote(key: number, velocity: number, sampleId: string | null) {
    if (transport)
        return;
    if (sampleId)
        previewSample(sampleId, key, velocity, 0.3);
    else
        playNote(key, velocity, 300);
}

export function setLoop(value: boolean) {
    isLooping = value;
}

// In ms, set by ear: the latency that the browser does not know
export function setSampleDelay(value: number) {
    sampleDelay = value;
}

export async function startPlayback(helper, notes: PatternNote[], bpm: number, loop: boolean) {
    stopTransport();
    const hasSamples = notes.some(note => note.sampleId);
    if (notes.length === 0 || (!output && !hasSamples))
        return false;

    if (hasSamples)
        await resumeAudio();

    isLooping = loop;

    const rowMs = getRowDuration(bpm);
    const start = performance.now() + getStartDelay(hasSamples);
    const queues = createQueues(notes, rowMs, start, () => isLooping);
    let passEnd = start + ROW_COUNT * rowMs;

    const tick = (now: number) => {
        if (hasSamples)
            syncClock();
        queues.forEach(queue => queue.tick(now));
        if (now < passEnd)
            return;
        if (isLooping)
            passEnd += ROW_COUNT * rowMs;
        else
            stopTransport();
    };

    runTransport({ helper, rowMs, start, tick, stop: () => queues.forEach(queue => queue.stop()) });
    return true;
}

// The other notes of the pattern are played during the recording
export async function startRecording(helper, otherNotes: PatternNote[], sampleId: string | null, bpm: number) {
    stopTransport();
    if (!output)
        return false;

    await resumeAudio();

    // Disconnected in the meantime
    if (!output)
        return false;

    const rowMs = getRowDuration(bpm);
    const start = performance.now() + getStartDelay(true) + ROWS_PER_BAR * rowMs; // One bar of count-in
    const end = start + ROW_COUNT * rowMs;
    const queues = createQueues(otherNotes, rowMs, start, () => false);
    const heldNotes = new Map<number, { row: number, velocity: number, time: number }>();
    let nextBeat = -ROWS_PER_BAR;

    const tick = (now: number) => {
        syncClock();
        while (nextBeat < ROW_COUNT && start + nextBeat * rowMs <= now + SAMPLE_LOOKAHEAD_MS) {
            playClick(getSyncedTime(start + nextBeat * rowMs), nextBeat % ROWS_PER_BAR === 0);
            nextBeat += ROWS_PER_BEAT;
        }
        queues.forEach(queue => queue.tick(now));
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
        queues.forEach(queue => queue.stop());
    };

    runTransport({ helper, rowMs, start, tick, stop, noteOn, noteOff, sampleId });
    return true;
}

// Time to send the first notes
function getStartDelay(hasAudio: boolean) {
    return START_DELAY_MS + (hasAudio ? Math.min(getAudioLatency() * 1000, SAMPLE_LOOKAHEAD_MS) + Math.max(0, -sampleDelay) : 0);
}

// The GO:KEYS and the computer do not need the same advance
function createQueues(notes: PatternNote[], rowMs: number, start: number, canLoop: () => boolean): NoteQueue[] {
    const keyboardNotes = new Map<number, number>(); // key => time of the note on
    const voices = new Map<string, Voice>();
    const getVoiceId = (note: PatternNote) => `${note.sampleId} ${note.key}`;

    const keyboardQueue = createQueue(notes.filter(note => !note.sampleId), rowMs, start, LOOKAHEAD_MS, canLoop, {
        noteOn: (note, time) => {
            keyboardNotes.set(note.key, time);
            sendNoteOn(note.key, note.velocity, time);
        },
        noteOff: (note, time) => {
            if (keyboardNotes.delete(note.key))
                sendNoteOff(note.key, time);
        },
        // Only the notes of the pattern: "All Notes Off" would also stop those played by hand
        stop: () => keyboardNotes.forEach((time, key) => sendNoteOff(key, Math.max(performance.now(), time + NOTE_GAP_MS)))
    });

    const sampleQueue = createQueue(notes.filter(note => note.sampleId), rowMs, start, SAMPLE_LOOKAHEAD_MS, canLoop, {
        noteOn: (note, time) => {
            const voice = startSample(note.sampleId, note.key, note.velocity, getSyncedTime(time + sampleDelay));
            if (voice)
                voices.set(getVoiceId(note), voice);
        },
        noteOff: (note, time) => {
            voices.get(getVoiceId(note))?.stop(getSyncedTime(time + sampleDelay));
            voices.delete(getVoiceId(note));
        },
        stop: stopSamples
    });

    return [keyboardQueue, sampleQueue];
}

interface QueueOutput {
    noteOn: (note: PatternNote, time: number) => void;
    noteOff: (note: PatternNote, time: number) => void;
    stop: () => void;
}

function createQueue(notes: PatternNote[], rowMs: number, start: number, lookahead: number, canLoop: () => boolean, queueOutput: QueueOutput): NoteQueue {
    const events = getPatternEvents(notes, rowMs);
    let passStart = start;
    let index = 0;

    const tick = (now: number) => {
        while (events.length > 0) {
            if (index === events.length) {
                if (!canLoop())
                    return;
                passStart += ROW_COUNT * rowMs;
                index = 0;
            }

            const { offset, note, isOn } = events[index];
            const time = passStart + offset;
            if (time > now + lookahead)
                return;
            index++;

            if (!isOn)
                queueOutput.noteOff(note, time);
            else if (time >= now - MAX_LATE_MS)
                queueOutput.noteOn(note, time);
        }
    };

    return { tick, stop: queueOutput.stop };
}

// Returns false if nothing was running
export function stopTransport() {
    if (!transport)
        return false;

    const stopped = transport;
    transport = null;
    clearInterval(stopped.timer);
    stopped.stop();
    liveVoices.clear();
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
            const nextRows = notes.filter(n => n.sampleId === note.sampleId && n.key === note.key && n.row > note.row).map(n => n.row);
            const endRow = Math.min(note.row + note.length, ROW_COUNT, ...nextRows);
            return [
                { offset: note.row * rowMs, note, isOn: true },
                { offset: endRow * rowMs - NOTE_GAP_MS, note, isOn: false }
            ];
        })
        .sort((a, b) => a.offset - b.offset);
}

// Played by the computer: the keyboard would use the current tone
function playClick(time: number, isAccent: boolean) {
    const context = getAudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = isAccent ? 1600 : 1000;
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + 0.05);
}

// Do not leave notes playing on the keyboard when the page is closed
window.addEventListener('pagehide', () => {
    releasePianoKeys();
    stopTransport();
});
