import {
    closeRecorder, connectRecorder, encodeWav, getAudioContext, getAudioLatency, getInputError, getInputLatency, getLiveTime, getProcessedTime,
    getSyncedTime, openStream, preventClipping, previewSample, renderSamples, resumeAudio, startSample, stopSamples, syncClock,
    type AudioTake, type RecorderInput, type RenderedNote, type Voice
} from './Panels/SampleList.razor.js';
import { downloadBlob } from './Panels/SettingsPanel.razor.js';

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

// The keyboard uses the new tone from the next note
function sendTone(channel: number, msb: number, lsb: number, pc: number, time = 0) {
    const ch = Math.max(1, Math.min(channel, 16)) - 1;
    const msbVal = Math.max(0, Math.min(msb, 127));
    const lsbVal = Math.max(0, Math.min(lsb, 127));
    const pcVal = Math.max(1, Math.min(pc, 128)) - 1;

    output?.send([0xB0 | ch, 0x00, msbVal], time);
    output?.send([0xB0 | ch, 0x20, lsbVal], time);
    output?.send([0xC0 | ch, pcVal], time);
}

export function sendProgramChange(channel, msb, lsb, pc, playPreview = true) {
    if (!output)
        return;

    console.log(`🎹 PC to channel ${channel}: MSB=${msb}, LSB=${lsb}, PC=${pc}`);

    sendTone(channel, msb, lsb, pc);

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
const ROWS_PER_BEAT = 4;
const ROWS_PER_BAR = 16;

const TICK_MS = 25;
const LOOKAHEAD_MS = 100; // Messages are sent in advance, with a timestamp: the timer does not need to be precise
const SAMPLE_LOOKAHEAD_MS = 400; // Longer, for the latency of the audio output
const START_DELAY_MS = 150;
const MAX_LATE_MS = 50; // After a slowdown (tab in the background), skip the late notes
const NOTE_GAP_MS = 2; // So that a key can be played again on the row where it is released
const TONE_ADVANCE_MS = 10; // The keyboard must have the tone before the first note of the pattern

// sampleId: null for a note played by the GO:KEYS
interface PatternNote { row: number; key: number; velocity: number; length: number; sampleId: string | null; }
// tone: null to keep the current one
interface PlayedPattern { notes: PatternNote[]; bpm: number; rowCount: number; tone: { msb: number, lsb: number, pc: number } | null; }
interface PatternEvent { offset: number; note: PatternNote; isOn: boolean; }

// Plays the notes of the patterns, in advance
interface NoteQueue {
    tick: (now: number) => void;
    stop: () => void;
}

interface Transport {
    helper: any;
    timer: number;
    rowMs: number;
    rowCount: number;
    start: number; // Time of row 0 of the current pattern, base performance.now()
    lastRow: number | null;
    tick: (now: number, current: Transport) => void;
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

// order: indexes of the patterns to play one after the other. The loop goes back to the first one, even when starting from another.
// onFinished: called when it stops, with isComplete true if the end of the song was reached, and the time of its start
export async function startPlayback(helper, patterns: PlayedPattern[], order: number[], firstIndex: number, loop: boolean,
    onFinished: ((isComplete: boolean, start: number) => void) | null = null) {
    stopTransport();
    const hasSamples = patterns.some(pattern => pattern.notes.some(note => note.sampleId));
    if (patterns.every(pattern => pattern.notes.length === 0) || (!output && !hasSamples))
        return false;

    // The audio clock also places the recorded audio of the keyboard
    const usesAudio = hasSamples || !!onFinished;
    if (usesAudio)
        await resumeAudio();

    isLooping = loop;

    const start = performance.now() + getStartDelay(hasSamples);
    const queues = createQueues(patterns, order, firstIndex, start, () => isLooping);
    let index = firstIndex;
    let isComplete = false;

    const tick = (now: number, current: Transport) => {
        if (usesAudio)
            syncClock();
        queues.forEach(queue => queue.tick(now));

        // Can be several patterns after a slowdown
        let end: number;
        while (now >= (end = current.start + current.rowCount * current.rowMs)) {
            if (index === order.length - 1 && !isLooping) {
                isComplete = true;
                stopTransport();
                return;
            }
            index = (index + 1) % order.length;
            const pattern = patterns[order[index]];
            current.start = end;
            current.rowMs = getRowDuration(pattern.bpm);
            current.rowCount = pattern.rowCount;
            current.lastRow = null;
            helper.invokeMethod('OnPatternStarted', index);
        }
    };

    const { bpm, rowCount } = patterns[order[index]];
    const stop = () => {
        queues.forEach(queue => queue.stop());
        onFinished?.(isComplete, start);
    };
    runTransport({ helper, rowMs: getRowDuration(bpm), rowCount, start, tick, stop });
    return true;
}

// ---------- Songs: export to a WAV file ----------

const EXPORT_SAMPLE_RATE = 48000;
const CAPTURE_TAIL_SECONDS = 2; // The keyboard still sounds after the last note: release, reverb

// Notes of the samples, played once in the order of the song, with the same ends as the playback
function getSongNotes(patterns: PlayedPattern[], order: number[]) {
    const notes: RenderedNote[] = [];
    let stepStart = 0;
    for (const { events, duration } of getSteps(patterns, order, note => !!note.sampleId)) {
        const starts = new Map<PatternNote, number>();
        for (const { offset, note, isOn } of events) {
            if (isOn)
                starts.set(note, stepStart + offset);
            else
                notes.push({ sampleId: note.sampleId, key: note.key, velocity: note.velocity, start: starts.get(note) / 1000, end: (stepStart + offset) / 1000 });
        }
        stepStart += duration;
    }
    return { notes, seconds: stepStart / 1000 };
}

// Only the samples: the computer cannot make the sound of the GO:KEYS. Faster than real time
export async function exportSongWav(fileName: string, patterns: PlayedPattern[], order: number[]) {
    const { notes, seconds } = getSongNotes(patterns, order);
    const take = await renderSamples(notes, Math.ceil(seconds * EXPORT_SAMPLE_RATE), EXPORT_SAMPLE_RATE);
    preventClipping(take);
    downloadBlob(fileName, encodeWav(take));
}

// Plays the song once from the start, and records the GO:KEYS from its audio input. The samples are rendered, then added at their place.
// Returns an error, or null if it started: OnAudioExported tells the end. The playback is stopped like the others
export async function recordSongAudio(helper, patterns: PlayedPattern[], order: number[], fileName: string, inputId: string | null): Promise<string | null> {
    stopTransport();
    if (!output)
        return 'The keyboard is not connected.';
    if (!navigator.mediaDevices)
        return 'This browser cannot record audio.';

    let input: RecorderInput;
    try {
        input = await connectRecorder(await openStream(inputId));
    }
    catch (e) {
        console.error('🎙️ Song audio:', e);
        return getInputError(e);
    }

    const chunks: Float32Array[][] = [];
    let recordStart: number | null = null; // Context time of the first recorded frame
    let isInputLost = false;
    let onRecordingStopped: () => void = null;

    input.node.port.onmessage = ({ data }) => {
        if (data.type === 'stopped')
            onRecordingStopped?.();
        else if (data.channels) {
            recordStart ??= data.startTime;
            chunks.push(data.channels);
        }
    };
    input.stream.getAudioTracks()[0].onended = () => {
        isInputLost = true;
        stopTransport();
    };
    input.node.port.postMessage('start');

    const finish = async (isComplete: boolean, start: number) => {
        if (isComplete)
            await new Promise(resolve => setTimeout(resolve, CAPTURE_TAIL_SECONDS * 1000));
        if (!isInputLost) {
            await new Promise<void>(resolve => {
                onRecordingStopped = resolve;
                input.node.port.postMessage('stop');
            });
        }
        closeRecorder(input);

        if (!isComplete || isInputLost || recordStart === null) {
            helper.invokeMethod('OnAudioExported', false, isInputLost ? 'The audio input was disconnected: no file was made.' : 'The song was stopped: no file was made.');
            return;
        }

        try {
            const sampleRate = input.node.context.sampleRate;
            const recorded = joinChunks(chunks);
            // Frame of the recording where the song starts: the keyboard is heard there
            const firstFrame = Math.round((getProcessedTime(start) + getInputLatency(input) - recordStart) * sampleRate);
            const { notes, seconds } = getSongNotes(patterns, order);
            const take = await renderSamples(notes, Math.ceil((seconds + CAPTURE_TAIL_SECONDS) * sampleRate), sampleRate);
            mixInto(take, recorded, firstFrame);
            preventClipping(take);
            downloadBlob(fileName, encodeWav(take));
            helper.invokeMethod('OnAudioExported', true, null);
        }
        catch (e) {
            console.error('🎙️ Song audio:', e);
            helper.invokeMethod('OnAudioExported', false, 'The audio file could not be made.');
        }
    };

    const isStarted = await startPlayback(helper, patterns, order, 0, false, (isComplete, start) => finish(isComplete, start));
    if (!isStarted) {
        closeRecorder(input);
        return 'Nothing to play: the patterns are empty.';
    }
    return null;
}

function joinChunks(chunks: Float32Array[][]): Float32Array[] {
    const frameCount = chunks.reduce((sum, chunk) => sum + chunk[0].length, 0);
    return [0, 1].map(channel => {
        const samples = new Float32Array(frameCount);
        let offset = 0;
        for (const chunk of chunks) {
            samples.set(chunk[channel], offset);
            offset += chunk[channel].length;
        }
        return samples;
    });
}

// Adds the recording to the take, from one of its frames: negative if the recording started too late
function mixInto({ channels }: AudioTake, recorded: Float32Array[], firstFrame: number) {
    channels.forEach((samples, channel) => {
        const source = recorded[channel];
        for (let i = Math.max(0, -firstFrame); i < samples.length && firstFrame + i < source.length; i++)
            samples[i] += source[firstFrame + i];
    });
}

// The other notes of the pattern are played during the recording
export async function startRecording(helper, pattern: PlayedPattern, sampleId: string | null) {
    stopTransport();
    if (!output)
        return false;

    await resumeAudio();

    // Disconnected in the meantime
    if (!output)
        return false;

    const { rowCount } = pattern;
    const rowMs = getRowDuration(pattern.bpm);
    const start = performance.now() + getStartDelay(true) + ROWS_PER_BAR * rowMs; // One bar of count-in
    const end = start + rowCount * rowMs;
    const queues = createQueues([pattern], [0], 0, start, () => false);
    const heldNotes = new Map<number, { row: number, velocity: number, time: number }>();
    let nextBeat = -ROWS_PER_BAR;

    const tick = (now: number) => {
        syncClock();
        while (nextBeat < rowCount && start + nextBeat * rowMs <= now + SAMPLE_LOOKAHEAD_MS) {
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
            length: Math.max(1, Math.min(length, rowCount - note.row))
        });
    };

    const noteOn = (key: number, velocity: number, time: number) => {
        noteOff(key, time);

        const row = Math.round((time - start) / rowMs);
        if (row >= 0 && row < rowCount)
            heldNotes.set(key, { row, velocity, time });
    };

    const stop = () => {
        const time = Math.min(performance.now(), end);
        [...heldNotes.keys()].forEach(key => noteOff(key, time));
        queues.forEach(queue => queue.stop());
    };

    runTransport({ helper, rowMs, rowCount, start, tick, stop, noteOn, noteOff, sampleId });
    return true;
}

// Time to send the first notes
function getStartDelay(hasAudio: boolean) {
    return START_DELAY_MS + (hasAudio ? Math.min(getAudioLatency() * 1000, SAMPLE_LOOKAHEAD_MS) + Math.max(0, -sampleDelay) : 0);
}

// The GO:KEYS and the computer do not need the same advance
function createQueues(patterns: PlayedPattern[], order: number[], firstIndex: number, start: number, canLoop: () => boolean): NoteQueue[] {
    const keyboardNotes = new Map<number, number>(); // key => time of the note on
    const voices = new Map<string, Voice>();
    let currentTone = '';
    const getVoiceId = (note: PatternNote) => `${note.sampleId} ${note.key}`;

    const keyboardQueue = createQueue(getSteps(patterns, order, note => !note.sampleId), firstIndex, start, LOOKAHEAD_MS, canLoop, {
        startPattern: ({ tone }, time) => {
            if (!tone || currentTone === JSON.stringify(tone))
                return;
            currentTone = JSON.stringify(tone);
            sendTone(4, tone.msb, tone.lsb, tone.pc, time - TONE_ADVANCE_MS);
        },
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

    const sampleQueue = createQueue(getSteps(patterns, order, note => !!note.sampleId), firstIndex, start, SAMPLE_LOOKAHEAD_MS, canLoop, {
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

interface QueueStep { events: PatternEvent[]; duration: number; pattern: PlayedPattern; }

interface QueueOutput {
    startPattern?: (pattern: PlayedPattern, time: number) => void;
    noteOn: (note: PatternNote, time: number) => void;
    noteOff: (note: PatternNote, time: number) => void;
    stop: () => void;
}

function getSteps(patterns: PlayedPattern[], order: number[], filter: (note: PatternNote) => boolean): QueueStep[] {
    const steps = patterns.map(pattern => {
        const rowMs = getRowDuration(pattern.bpm);
        return { events: getPatternEvents(pattern.notes.filter(filter), rowMs, pattern.rowCount), duration: pattern.rowCount * rowMs, pattern };
    });
    return order.map(index => steps[index]);
}

function createQueue(steps: QueueStep[], firstIndex: number, start: number, lookahead: number, canLoop: () => boolean, queueOutput: QueueOutput): NoteQueue {
    let stepIndex = firstIndex;
    let stepStart = start;
    let index = -1; // -1: the pattern is not started

    const tick = (now: number) => {
        while (true) {
            const { events, duration, pattern } = steps[stepIndex];
            if (index === -1) {
                if (stepStart > now + lookahead)
                    return;
                queueOutput.startPattern?.(pattern, stepStart);
                index = 0;
            }

            if (index === events.length) {
                // Not before it is necessary: the loop can be turned off in the meantime
                if (stepStart + duration > now + lookahead || (stepIndex === steps.length - 1 && !canLoop()))
                    return;
                stepStart += duration;
                stepIndex = (stepIndex + 1) % steps.length;
                index = -1;
                continue;
            }

            const { offset, note, isOn } = events[index];
            const time = stepStart + offset;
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
        current.tick(now, current);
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
        row = Math.min(row, current.rowCount - 1);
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
function getPatternEvents(notes: PatternNote[], rowMs: number, rowCount: number): PatternEvent[] {
    return notes
        .flatMap(note => {
            const nextRows = notes.filter(n => n.sampleId === note.sampleId && n.key === note.key && n.row > note.row).map(n => n.row);
            const endRow = Math.min(note.row + note.length, rowCount, ...nextRows);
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
