import { closeRecorder, connectRecorder, encodeWav, getAudioContext, getAudioLatency, getInputError, getInputLatency, getLiveTime, getProcessedTime, getSyncedTime, openStream, preventClipping, previewSample, renderSamples, resumeAudio, startSample, stopSamples, syncClock } from './Panels/SampleList.razor.js';
import { downloadBlob } from './Panels/SettingsPanel.razor.js';
let midiAccess = null;
let output = null;
const instrumentName = ['go:keys', 'roland', 'bluetooth'];
let dotNetHelper = null;
export function setOnStateChangeCallback(dotnetRef) {
    dotNetHelper = dotnetRef;
    listenPianoKeys();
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
export function connectSimulatedMIDI() {
    output = {
        id: 'simulated',
        name: 'GO:KEYS (demo)',
        send: (data, timestamp = 0) => setTimeout(() => console.log('🎹 [demo] send', data.map(b => b.toString(16).padStart(2, '0')).join(' ')), Math.max(0, timestamp - performance.now())),
        close: async () => { }
    };
    return true;
}
const pianoPresses = new Map();
let pianoSampleId = null;
export function setPianoSample(sampleId) {
    pianoSampleId = sampleId;
}
function listenPianoKeys() {
    document.addEventListener('pointerdown', pressPianoKey);
    document.addEventListener('pointerup', releasePianoKey);
    document.addEventListener('pointercancel', releasePianoKey);
    document.addEventListener('keydown', pressComputerKey);
    document.addEventListener('keyup', releaseComputerKey);
    window.addEventListener('blur', releaseComputerKeys);
}
function pressPianoKey(event) {
    const element = event.target;
    if (event.button !== 0 || !element?.classList?.contains('piano-key'))
        return;
    if (pressKey(event.pointerId, Number(element.dataset.note), element))
        element.setPointerCapture(event.pointerId);
}
function releasePianoKey({ pointerId }) {
    releaseKey(pointerId);
}
function pressKey(id, key, element) {
    const sampleId = (transport?.noteOn ? transport.sampleId : pianoSampleId) ?? null;
    if (!sampleId && !output)
        return false;
    releaseKey(id);
    element?.classList.add('pressed');
    const velocity = 100;
    const now = performance.now();
    pianoPresses.set(id, { element, key, sampleId });
    if (!sampleId)
        sendNoteOn(key, velocity, now);
    handleNoteOn(key, velocity, now, sampleId);
    return true;
}
function releaseKey(id) {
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
const lowerKeys = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
    'Comma', 'KeyL', 'Period', 'Semicolon', 'Slash'];
const upperKeys = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
    'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'];
const computerKeys = new Map([
    ...lowerKeys.map((code, index) => [code, index]),
    ...upperKeys.map((code, index) => [code, index + 12])
]);
let computerFirstKey = null;
export function setComputerKeys(firstKey) {
    computerFirstKey = firstKey;
    if (firstKey === null)
        releaseComputerKeys();
}
function pressComputerKey(event) {
    const semitones = computerKeys.get(event.code);
    if (computerFirstKey === null || semitones === undefined || event.ctrlKey || event.altKey || event.metaKey
        || event.target.closest?.('input:not([type=range]), select, textarea'))
        return;
    event.preventDefault();
    const key = computerFirstKey + semitones;
    if (event.repeat || [...pianoPresses.values()].some(press => press.key === key))
        return;
    pressKey(event.code, key, document.querySelector(`.keyboard-panel .piano-key[data-note="${key}"]`));
}
function releaseComputerKey(event) {
    releaseKey(event.code);
}
function releaseComputerKeys() {
    [...pianoPresses.keys()].filter(id => typeof id === 'string').forEach(releaseKey);
}
export async function disconnectMIDI() {
    try {
        releasePianoKeys();
        if (stopTransport()) {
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
function sendTone(channel, msb, lsb, pc, time = 0) {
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
    const notes = [48, 55, 60];
    const velocity = 40;
    const duration = 40;
    const playNote = (note, delay) => {
        setTimeout(() => {
            output.send([0x93, note, velocity]);
            setTimeout(() => {
                output.send([0x83, note, 0]);
            }, duration);
        }, delay);
    };
    notes.forEach((note, index) => {
        playNote(note, index * (duration + 100));
    });
}
function manageMIDIMessage(message) {
    const [status, key, velocity] = message.data;
    if (status >= 144 && status < 160 && velocity > 0) {
        console.log(`🎹 Key pressed: ${key}, Velocity: ${velocity}`);
        handleNoteOn(key, velocity, message.timeStamp, getLiveSampleId());
    }
    else if (status >= 128 && status < 160) {
        console.log(`🎹 Key released: ${key}`);
        handleNoteOff(key, message.timeStamp);
    }
}
function handleNoteOn(key, velocity, time, sampleId) {
    firstKey ??= key;
    if (sampleId) {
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
function handleNoteOff(key, time) {
    liveVoices.get(key)?.stop(getLiveTime(time));
    liveVoices.delete(key);
    if (transport)
        transport.noteOff?.(key, time);
    else
        noteListener?.invokeMethod('OnNoteOff', key);
}
function sendNoteOn(key, velocity, time) {
    output?.send([0x93, key, velocity], time);
}
function sendNoteOff(key, time) {
    output?.send([0x83, key, 0], time);
}
function playNote(note = 60, velocity = 127, duration = 500, startTime = performance.now()) {
    sendNoteOn(note, velocity, startTime);
    sendNoteOff(note, startTime + duration);
}
const ROWS_PER_BEAT = 4;
const ROWS_PER_BAR = 16;
const TICK_MS = 25;
const LOOKAHEAD_MS = 100;
const SAMPLE_LOOKAHEAD_MS = 400;
const START_DELAY_MS = 150;
const MAX_LATE_MS = 50;
const NOTE_GAP_MS = 2;
const TONE_ADVANCE_MS = 10;
let transport = null;
let isLooping = true;
let sampleDelay = 0;
let noteListener = null;
let editedSampleId = null;
let firstKey = null;
const liveVoices = new Map();
export function setNoteListener(helper, sampleId) {
    noteListener = helper;
    editedSampleId = helper ? sampleId : null;
}
export function getFirstKey() {
    return firstKey;
}
export function resetFirstKey() {
    firstKey = null;
}
function getLiveSampleId() {
    return (transport ? transport.sampleId : editedSampleId) ?? null;
}
export function previewNote(key, velocity, sampleId) {
    if (transport)
        return;
    if (sampleId)
        previewSample(sampleId, key, velocity, 0.3);
    else
        playNote(key, velocity, 300);
}
export function setLoop(value) {
    isLooping = value;
}
export function setSampleDelay(value) {
    sampleDelay = value;
}
export async function startPlayback(helper, patterns, order, firstIndex, loop, onFinished = null) {
    stopTransport();
    const hasSamples = patterns.some(pattern => pattern.notes.some(note => note.sampleId));
    if (patterns.every(pattern => pattern.notes.length === 0) || (!output && !hasSamples))
        return false;
    const usesAudio = hasSamples || !!onFinished;
    if (usesAudio)
        await resumeAudio();
    isLooping = loop;
    const start = performance.now() + getStartDelay(hasSamples);
    const queues = createQueues(patterns, order, firstIndex, start, () => isLooping);
    let index = firstIndex;
    let isComplete = false;
    const tick = (now, current) => {
        if (usesAudio)
            syncClock();
        queues.forEach(queue => queue.tick(now));
        let end;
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
const EXPORT_SAMPLE_RATE = 48000;
const CAPTURE_TAIL_SECONDS = 2;
function getSongNotes(patterns, order) {
    const notes = [];
    let stepStart = 0;
    for (const { events, duration } of getSteps(patterns, order, note => !!note.sampleId)) {
        const starts = new Map();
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
export async function exportSongWav(fileName, patterns, order) {
    const { notes, seconds } = getSongNotes(patterns, order);
    const take = await renderSamples(notes, Math.ceil(seconds * EXPORT_SAMPLE_RATE), EXPORT_SAMPLE_RATE);
    preventClipping(take);
    downloadBlob(fileName, encodeWav(take));
}
export async function recordSongAudio(helper, patterns, order, fileName, inputId) {
    stopTransport();
    if (!output)
        return 'The keyboard is not connected.';
    if (!navigator.mediaDevices)
        return 'This browser cannot record audio.';
    let input;
    try {
        input = await connectRecorder(await openStream(inputId));
    }
    catch (e) {
        console.error('🎙️ Song audio:', e);
        return getInputError(e);
    }
    const chunks = [];
    let recordStart = null;
    let isInputLost = false;
    let onRecordingStopped = null;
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
    const finish = async (isComplete, start) => {
        if (isComplete)
            await new Promise(resolve => setTimeout(resolve, CAPTURE_TAIL_SECONDS * 1000));
        if (!isInputLost) {
            await new Promise(resolve => {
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
function joinChunks(chunks) {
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
function mixInto({ channels }, recorded, firstFrame) {
    channels.forEach((samples, channel) => {
        const source = recorded[channel];
        for (let i = Math.max(0, -firstFrame); i < samples.length && firstFrame + i < source.length; i++)
            samples[i] += source[firstFrame + i];
    });
}
export async function startRecording(helper, pattern, sampleId) {
    stopTransport();
    if (!output)
        return false;
    await resumeAudio();
    if (!output)
        return false;
    const { rowCount } = pattern;
    const rowMs = getRowDuration(pattern.bpm);
    const start = performance.now() + getStartDelay(true) + ROWS_PER_BAR * rowMs;
    const end = start + rowCount * rowMs;
    const queues = createQueues([pattern], [0], 0, start, () => false);
    const heldNotes = new Map();
    let nextBeat = -ROWS_PER_BAR;
    const tick = (now) => {
        syncClock();
        while (nextBeat < rowCount && start + nextBeat * rowMs <= now + SAMPLE_LOOKAHEAD_MS) {
            playClick(getSyncedTime(start + nextBeat * rowMs), nextBeat % ROWS_PER_BAR === 0);
            nextBeat += ROWS_PER_BEAT;
        }
        queues.forEach(queue => queue.tick(now));
        if (now >= end)
            stopTransport();
    };
    const noteOff = (key, time) => {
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
    const noteOn = (key, velocity, time) => {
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
function getStartDelay(hasAudio) {
    return START_DELAY_MS + (hasAudio ? Math.min(getAudioLatency() * 1000, SAMPLE_LOOKAHEAD_MS) + Math.max(0, -sampleDelay) : 0);
}
function createQueues(patterns, order, firstIndex, start, canLoop) {
    const keyboardNotes = new Map();
    const voices = new Map();
    let currentTone = '';
    const getVoiceId = (note) => `${note.sampleId} ${note.key}`;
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
function getSteps(patterns, order, filter) {
    const steps = patterns.map(pattern => {
        const rowMs = getRowDuration(pattern.bpm);
        return { events: getPatternEvents(pattern.notes.filter(filter), rowMs, pattern.rowCount), duration: pattern.rowCount * rowMs, pattern };
    });
    return order.map(index => steps[index]);
}
function createQueue(steps, firstIndex, start, lookahead, canLoop, queueOutput) {
    let stepIndex = firstIndex;
    let stepStart = start;
    let index = -1;
    const tick = (now) => {
        while (true) {
            const { events, duration, pattern } = steps[stepIndex];
            if (index === -1) {
                if (stepStart > now + lookahead)
                    return;
                queueOutput.startPattern?.(pattern, stepStart);
                index = 0;
            }
            if (index === events.length) {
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
function runTransport(options) {
    const current = { ...options, lastRow: null, timer: 0 };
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
function notifyRow(current, now) {
    let row = Math.floor((now - current.start) / current.rowMs);
    if (row >= 0)
        row = Math.min(row, current.rowCount - 1);
    else if (!current.noteOn || row < -ROWS_PER_BAR)
        return;
    if (row !== current.lastRow) {
        current.lastRow = row;
        current.helper.invokeMethod('OnRow', row);
    }
}
function getRowDuration(bpm) {
    return 60000 / bpm / ROWS_PER_BEAT;
}
function getPatternEvents(notes, rowMs, rowCount) {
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
function playClick(time, isAccent) {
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
window.addEventListener('pagehide', () => {
    releasePianoKeys();
    stopTransport();
});
