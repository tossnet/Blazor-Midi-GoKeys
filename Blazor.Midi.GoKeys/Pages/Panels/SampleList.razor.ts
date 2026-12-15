// Samples: storage, playback by the computer, and offline rendering to a WAV file. Also the audio input with the recorder worklet.
// Used by SampleService.cs, Home.razor.ts and AudioPanel.razor.ts.

import { downloadBlob } from './SettingsPanel.razor.js';

// Prefixed: all the sites hosted on the same github.io domain share the same storage
const DATABASE = 'Blazor-Midi-GoKeys';
const STORE = 'samples';

const MAX_SECONDS = 30;
const MIN_PEAK = 0.001; // -60 dB: nothing was recorded
const START_LEVEL = 0.01; // Beginning and end of the sound, relative to its peak: -40 and -50 dB
const END_LEVEL = 0.003;
const PEAK = 0.9;
const FADE_IN = 0.002;
const FADE_OUT = 0.03;
const MASTER_GAIN = 0.5; // Room for several notes together
const LOOP_PREVIEW_SECONDS = 3;
const LOOP_SEARCH_SECONDS = 0.02; // How far the loop can be moved to avoid a click
const RENDER_STEP_SECONDS = 1; // A WAV file is rendered in steps

export interface AudioTake { channels: Float32Array[]; sampleRate: number; }
interface SampleSettings { id: string; name: string; rootKey: number; volume: number; }
// In frames. Missing from the samples saved before the loops existed
interface SampleLoop { isLooped: boolean; loopStart: number; loopEnd: number; module: string | null; }
interface SampleInfo extends SampleSettings, SampleLoop { frameCount: number; }
interface Sample extends SampleSettings, Partial<SampleLoop>, AudioTake { }

// Times are in seconds, base context.currentTime
export interface Voice { stop: (time: number) => void; }
// A note to render, in seconds from the beginning of the file
export interface RenderedNote { sampleId: string; key: number; velocity: number; start: number; end: number; }

const samples = new Map<string, Sample>();
const buffers = new Map<string, AudioBuffer>();
const voices = new Set<Voice>();

let context: AudioContext | null = null;
let master: GainNode | null = null;
let clockOffset = 0; // performance.now() - context time when it is heard, in seconds
let clockMeasures = 0;
let isWorkletLoaded = false;

// ---------- Audio clock ----------

// Only one for the whole app
export function getAudioContext() {
    return context ??= new AudioContext();
}

export async function resumeAudio() {
    if (getAudioContext().state === 'running' && clockMeasures > 0)
        return;

    // Without audio device, do not wait forever
    await Promise.race([context.resume(), wait(500)]);

    // The clock is wrong just after the start: without this, the first notes would be late
    await wait(200);
    clockMeasures = 0;
    for (let i = 0; i < 10; i++) {
        syncClock();
        await wait(10);
    }
}

function wait(ms: number) {
    return new Promise<void>(resolve => setTimeout(resolve, ms));
}

// Delay between the context and the speakers, in seconds
export function getAudioLatency() {
    return getAudioContext().outputLatency || getAudioContext().baseLatency || 0;
}

// Average, because each measure is a few ms wrong. Then follows slowly: the two clocks drift
export function syncClock() {
    const { contextTime, performanceTime } = getAudioContext().getOutputTimestamp();
    const offset = contextTime > 0
        ? performanceTime / 1000 - contextTime
        : performance.now() / 1000 - context.currentTime + getAudioLatency();

    // The audio output has changed
    if (Math.abs(offset - clockOffset) > 0.05)
        clockMeasures = 0;

    clockMeasures++;
    clockOffset += (offset - clockOffset) * Math.max(1 / clockMeasures, 0.05);
}

// Context time to be heard at a performance.now() timestamp
export function getSyncedTime(time: number) {
    return Math.max(context.currentTime, time / 1000 - clockOffset);
}

// Context time processed at a performance.now() timestamp: it is heard later, after the latency of the output.
// An input recorded at that moment is processed even later, after the latency of the input
export function getProcessedTime(time: number) {
    return time / 1000 - clockOffset + getAudioLatency();
}

// The same as getSyncedTime, but as soon as possible: for the notes played by the user
export function getLiveTime(time: number) {
    return getAudioContext().currentTime + Math.max(0, time - performance.now()) / 1000;
}

// ---------- Audio input: takes of AudioPanel.razor.ts, audio of a song in Home.razor.ts ----------

const PREFERRED_INPUT = /go:?keys|roland/i;

export interface AudioDevice { id: string; name: string; }
export interface RecorderInput { stream: MediaStream; source: MediaStreamAudioSourceNode; node: AudioWorkletNode; }

export async function getInputDevices(): Promise<AudioDevice[]> {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
        // "communications" is only a Windows shortcut to one of the others
        .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications')
        .map((d, i) => ({ id: d.deviceId, name: d.label || `Input ${i + 1}` }));
}

// Without id, or if this input does not exist any more: the GO:KEYS if it is found, otherwise the default input
export async function openStream(deviceId: string | null): Promise<MediaStream> {
    let stream = await getStream(deviceId);
    if (stream.getAudioTracks()[0].getSettings().deviceId !== deviceId) {
        // The names are only known once the access is allowed
        const preferred = (await getInputDevices()).find(d => PREFERRED_INPUT.test(d.name));
        if (preferred) {
            stopStream(stream);
            stream = await getStream(preferred.id);
        }
    }
    return stream;
}

async function getStream(deviceId: string | null): Promise<MediaStream> {
    const audio: MediaTrackConstraints = {
        channelCount: { ideal: 2 },
        // Made for the voice, they damage the sound of an instrument
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
    };

    if (deviceId) {
        try {
            return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: deviceId } } });
        }
        catch (e) {
            if (e.name !== 'OverconstrainedError' && e.name !== 'NotFoundError')
                throw e;
        }
    }
    return await navigator.mediaDevices.getUserMedia({ audio });
}

export function stopStream(stream: MediaStream) {
    stream.getTracks().forEach(track => track.stop());
}

// The stream goes to the recorder worklet, which sends the level, and the samples between 'start' and 'stop'
export async function connectRecorder(stream: MediaStream): Promise<RecorderInput> {
    await resumeAudio();
    const context = getAudioContext();
    if (!isWorkletLoaded) {
        await context.audioWorklet.addModule('./js/recorder-worklet.js');
        isWorkletLoaded = true;
    }

    const source = context.createMediaStreamSource(stream);
    // Always stereo: a mono input is copied to both channels
    const node = new AudioWorkletNode(context, 'recorder', { channelCount: 2, channelCountMode: 'explicit' });
    // Its output is silent: the keyboard is already heard directly. But it must be connected to run
    source.connect(node).connect(context.destination);
    return { stream, source, node };
}

export function closeRecorder({ stream, source, node }: RecorderInput) {
    node.port.onmessage = null;
    source.disconnect();
    node.disconnect();
    stopStream(stream);
}

// Delay between the sound at the input and its samples in the worklet, in seconds
export function getInputLatency({ stream }: RecorderInput) {
    const { latency } = stream.getAudioTracks()[0].getSettings() as MediaTrackSettings & { latency?: number };
    return latency || getAudioContext().baseLatency || 0;
}

export function getInputError(e): string {
    return e?.name === 'NotAllowedError' ? 'The access to the audio input is blocked: allow the microphone for this site in your browser.'
        : e?.name === 'NotFoundError' ? 'No audio input was found.'
        : `The audio input could not be opened: ${e?.message}`;
}

// ---------- Playback ----------

// As in ProTracker, the speed gives the pitch. Null if the sample is not in this browser
export function startSample(id: string, key: number, velocity: number, time: number): Voice | null {
    const sample = samples.get(id);
    if (!sample)
        return null;

    if (!master) {
        master = getAudioContext().createGain();
        master.gain.value = MASTER_GAIN;
        master.connect(context.destination);
    }

    const { voice, source, gain } = createVoice(context, master, sample, key, velocity, time);
    voices.add(voice);
    source.onended = () => {
        voices.delete(voice);
        gain.disconnect();
    };
    return voice;
}

// On the context of the page, or on an offline one
function createVoice(target: BaseAudioContext, destination: AudioNode, sample: Sample, key: number, velocity: number, time: number) {
    const source = target.createBufferSource();
    source.buffer = getBuffer(sample);
    source.playbackRate.value = 2 ** ((key - sample.rootKey) / 12);
    if (hasLoop(sample)) {
        source.loop = true;
        source.loopStart = sample.loopStart / sample.sampleRate;
        source.loopEnd = sample.loopEnd / sample.sampleRate;
    }

    const gain = target.createGain();
    const level = sample.volume / 100 * (velocity / 127) ** 2; // Usual response to the velocity
    gain.gain.value = level;
    source.connect(gain).connect(destination);
    source.start(time);

    const voice: Voice = {
        stop: stopTime => {
            stopTime = Math.max(stopTime, target.currentTime);
            if (stopTime <= time) {
                source.stop(); // Not started yet
                return;
            }
            gain.gain.cancelScheduledValues(0);
            gain.gain.setValueAtTime(level, stopTime);
            gain.gain.linearRampToValueAtTime(0, stopTime + FADE_OUT);
            source.stop(stopTime + FADE_OUT);
        }
    };
    return { voice, source, gain };
}

export function stopSamples() {
    voices.forEach(voice => voice.stop(0));
}

export async function previewSample(id: string, key: number, velocity: number, seconds: number | null = null) {
    await resumeAudio();
    stopSamples();
    // A loop would never end
    if (!seconds && samples.has(id) && hasLoop(samples.get(id)))
        seconds = LOOP_PREVIEW_SECONDS;
    const voice = startSample(id, key, velocity, context.currentTime);
    if (seconds)
        voice?.stop(context.currentTime + seconds);
}

function hasLoop(sample: Sample) {
    return sample.isLooped && sample.loopEnd > sample.loopStart;
}

function getBuffer(sample: Sample) {
    let buffer = buffers.get(sample.id);
    if (!buffer) {
        // Not created by a context: it can be played by any of them
        buffer = new AudioBuffer({ numberOfChannels: sample.channels.length, length: sample.channels[0].length, sampleRate: sample.sampleRate });
        sample.channels.forEach((channel, i) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, i));
        buffers.set(sample.id, buffer);
    }
    return buffer;
}

// ---------- Rendering ----------

// Faster than real time, and exact: stereo, with the level of the playback. The missing samples are silent
export async function renderSamples(notes: RenderedNote[], frameCount: number, sampleRate: number): Promise<AudioTake> {
    const offline = new OfflineAudioContext(2, Math.max(1, frameCount), sampleRate);
    const output = offline.createGain();
    output.gain.value = MASTER_GAIN;
    output.connect(offline.destination);

    // Each node costs at each block, even before it starts: the voices are only made shortly before their note
    const sorted = [...notes].sort((a, b) => a.start - b.start);
    let next = 0;
    const addVoices = (until: number) => {
        for (; next < sorted.length && sorted[next].start < until; next++) {
            const note = sorted[next];
            const sample = samples.get(note.sampleId);
            if (!sample)
                continue;
            const { voice, source, gain } = createVoice(offline, output, sample, note.key, note.velocity, note.start);
            voice.stop(note.end);
            source.onended = () => gain.disconnect();
        }
    };

    addVoices(RENDER_STEP_SECONDS);
    for (let time = RENDER_STEP_SECONDS; time < frameCount / sampleRate; time += RENDER_STEP_SECONDS) {
        const until = time + RENDER_STEP_SECONDS;
        offline.suspend(time).then(() => {
            addVoices(until);
            offline.resume();
        });
    }

    const buffer = await offline.startRendering();
    return { channels: [buffer.getChannelData(0), buffer.getChannelData(1)], sampleRate };
}

// Lowers the level only if it would clip
export function preventClipping({ channels }: AudioTake) {
    let peak = 0;
    for (const samples of channels)
        for (let i = 0; i < samples.length; i++)
            peak = Math.max(peak, Math.abs(samples[i]));
    if (peak > 1)
        channels.forEach(samples => samples.forEach((value, i) => samples[i] = value / peak));
}

// PCM, 24 bits
export function encodeWav({ channels, sampleRate }: AudioTake) {
    const bytesPerSample = 3;
    const frameSize = channels.length * bytesPerSample;
    const dataSize = channels[0].length * frameSize;
    const view = new DataView(new ArrayBuffer(44 + dataSize));
    const writeText = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));

    writeText(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeText(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); // Size of the format
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, channels.length, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * frameSize, true);
    view.setUint16(32, frameSize, true);
    view.setUint16(34, bytesPerSample * 8, true);
    writeText(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < channels[0].length; i++) {
        for (const samples of channels) {
            const value = Math.max(-0x800000, Math.min(0x7FFFFF, Math.round(samples[i] * 0x800000)));
            view.setUint16(offset, value & 0xFFFF, true);
            view.setInt8(offset + 2, value >> 16);
            offset += bytesPerSample;
        }
    }
    return new Blob([view], { type: 'audio/wav' });
}

// ---------- Library ----------

export async function loadSamples() {
    const saved: Sample[] = await execute('readonly', store => store.getAll());
    saved.forEach(sample => samples.set(sample.id, sample));
    return saved.map(getInfo);
}

export async function createSample(take: AudioTake, name: string, rootKey: number) {
    const audio = prepare(take);
    if (!audio)
        return { sample: null, isCut: false, error: 'The recording is silent.' };

    const sample: Sample = { id: crypto.randomUUID(), name, rootKey, volume: 100, channels: audio.channels, sampleRate: take.sampleRate };
    try {
        await execute('readwrite', store => store.put(sample));
    }
    catch (e) {
        console.error('🎙️ Sample:', e);
        return { sample: null, isCut: false, error: 'The sample could not be saved in this browser.' };
    }
    samples.set(sample.id, sample);
    navigator.storage?.persist?.(); // Asks the browser not to delete it when it needs space
    return { sample: getInfo(sample), isCut: audio.isCut, error: null };
}

// 8 bits, signed. Kept as it is: without its silences, the loop would not be at the right place
export async function importSample({ frameCount, ...info }: SampleInfo, audio: Uint8Array, sampleRate: number) {
    const sample: Sample = { ...info, channels: [Float32Array.from(audio, value => (value << 24 >> 24) / 128)], sampleRate };
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
    navigator.storage?.persist?.();
}

export async function updateSample(info: SampleInfo) {
    const previous = samples.get(info.id);
    const sample: Sample = { ...previous, ...info };
    const { loopStart, loopEnd } = getInfo(previous);
    if (hasLoop(sample) && (sample.loopStart !== loopStart || sample.loopEnd !== loopEnd))
        smoothLoop(sample);
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
    return getInfo(sample);
}

// Both ends of the loop where the wave crosses zero while rising: otherwise it clicks each time it is repeated
function smoothLoop(sample: Sample) {
    const start = findCrossing(sample, sample.loopStart);
    const end = findCrossing(sample, sample.loopEnd);
    if (end > start) {
        sample.loopStart = start;
        sample.loopEnd = end;
    }
}

function findCrossing({ channels: [audio], sampleRate }: Sample, frame: number) {
    const isCrossing = (i: number) => i > 0 && i < audio.length && audio[i - 1] < 0 && audio[i] >= 0;
    const maxDistance = Math.round(LOOP_SEARCH_SECONDS * sampleRate);
    for (let distance = 0; distance <= maxDistance; distance++) {
        if (isCrossing(frame - distance))
            return frame - distance;
        if (isCrossing(frame + distance))
            return frame + distance;
    }
    return frame;
}

export async function deleteSample(id: string) {
    await execute('readwrite', store => store.delete(id));
    samples.delete(id);
    buffers.delete(id);
}

function getInfo({ id, name, rootKey, volume, channels, isLooped = false, loopStart = 0, loopEnd = 0, module = null }: Sample): SampleInfo {
    return { id, name, rootKey, volume, frameCount: channels[0].length, isLooped, loopStart, loopEnd, module };
}

// ---------- Song files (SongFile.cs): gzip of a JSON, with the audio of the samples ----------

interface FileAudio { sampleRate: number; channels: string[]; } // Base64 of the Float32Array: nothing is lost
interface SongFileRead { isSongFile: boolean; json: string | null; }

const GZIP_SIGNATURE = [0x1f, 0x8b];
const pendingAudio = new Map<string, AudioTake>(); // Audio of the file being imported, by sample id in the file

// The JSON comes from C#, without the audio
export async function exportSongFile(fileName: string, json: string) {
    const file = JSON.parse(json);
    for (const info of file.samples) {
        const { sampleRate, channels } = samples.get(info.id);
        Object.assign(info, { sampleRate, channels: channels.map(toBase64) } satisfies FileAudio);
    }
    const stream = new Blob([JSON.stringify(file)]).stream().pipeThrough(new CompressionStream('gzip'));
    downloadBlob(fileName, await new Response(stream).blob());
}

// Reads the file chosen in the input. Not a song file: it may be an Amiga module. Its audio waits for importFileSample
export async function readSongFile(inputId: string): Promise<SongFileRead> {
    pendingAudio.clear();
    const file = (document.getElementById(inputId) as HTMLInputElement)?.files?.[0];
    const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (!GZIP_SIGNATURE.every((value, i) => start[i] === value))
        return { isSongFile: false, json: null };

    // Invalid: C# gives the error
    let content;
    try {
        content = JSON.parse(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text());
    }
    catch {
        return { isSongFile: true, json: null };
    }

    for (const info of Array.isArray(content?.samples) ? content.samples : []) {
        const { sampleRate, channels } = info ?? {};
        if (typeof info?.id === 'string' && sampleRate > 0 && Array.isArray(channels) && channels.length > 0) {
            const audio = channels.map(fromBase64);
            if (audio.every(channel => channel.length === audio[0].length && channel.length > 0))
                pendingAudio.set(info.id, { sampleRate, channels: audio });
        }
        delete info?.sampleRate;
        delete info?.channels;
    }
    return { isSongFile: true, json: JSON.stringify(content) };
}

// The sample has a new id and maybe a new name. False if the file has no audio for it
export async function importFileSample(fileId: string, info: SampleInfo) {
    const audio = pendingAudio.get(fileId);
    if (!audio)
        return false;

    const { frameCount, ...settings } = info;
    const sample: Sample = { ...settings, ...audio };
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
    navigator.storage?.persist?.();
    return true;
}

export function clearPendingAudio() {
    pendingAudio.clear();
}

function toBase64(channel: Float32Array) {
    const bytes = new Uint8Array(channel.buffer, channel.byteOffset, channel.byteLength);
    let text = '';
    // In parts: fromCharCode takes a limited number of arguments
    for (let i = 0; i < bytes.length; i += 0x8000)
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
}

function fromBase64(base64: unknown) {
    if (typeof base64 !== 'string')
        return new Float32Array(0);
    const text = atob(base64);
    const bytes = new Uint8Array(text.length - text.length % 4);
    for (let i = 0; i < bytes.length; i++)
        bytes[i] = text.charCodeAt(i);
    return new Float32Array(bytes.buffer);
}

// Removes the silences, and sets the level. Null if there is only silence
function prepare({ channels, sampleRate }: AudioTake) {
    const [left, right = left] = channels;
    const getLevel = (i: number) => Math.max(Math.abs(left[i]), Math.abs(right[i]));

    let peak = 0;
    for (let i = 0; i < channels[0].length; i++)
        peak = Math.max(peak, getLevel(i));
    if (peak < MIN_PEAK)
        return null;

    let start = 0;
    while (getLevel(start) < peak * START_LEVEL)
        start++;
    let end = channels[0].length;
    while (getLevel(end - 1) < peak * END_LEVEL)
        end--;

    const fadeIn = Math.round(FADE_IN * sampleRate);
    const fadeOut = Math.round(FADE_OUT * sampleRate);
    start = Math.max(0, start - fadeIn);
    const isCut = end - start > MAX_SECONDS * sampleRate;
    if (isCut)
        end = start + MAX_SECONDS * sampleRate;

    return {
        isCut,
        channels: channels.map(samples => samples.slice(start, end).map((value, i, { length }) =>
            value * PEAK / peak * Math.min(1, i / fadeIn, (length - 1 - i) / fadeOut)))
    };
}

async function execute<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    try {
        return await new Promise<T>((resolve, reject) => {
            const transaction = database.transaction(STORE, mode);
            const request = action(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request.result);
            transaction.onabort = () => reject(transaction.error);
        });
    }
    finally {
        database.close();
    }
}
