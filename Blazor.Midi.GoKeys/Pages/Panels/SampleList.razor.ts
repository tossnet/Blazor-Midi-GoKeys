// Samples: storage, and playback by the computer. Used by SampleService.cs, Home.razor.ts and AudioPanel.razor.ts.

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

export interface AudioTake { channels: Float32Array[]; sampleRate: number; }
interface SampleInfo { id: string; name: string; rootKey: number; volume: number; }
interface Sample extends SampleInfo, AudioTake { }

// Times are in seconds, base context.currentTime
export interface Voice { stop: (time: number) => void; }

const samples = new Map<string, Sample>();
const buffers = new Map<string, AudioBuffer>();
const voices = new Set<Voice>();

let context: AudioContext | null = null;
let master: GainNode | null = null;
let clockOffset = 0; // performance.now() - context time when it is heard, in seconds
let clockMeasures = 0;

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

// The same, but as soon as possible: for the notes played by the user
export function getLiveTime(time: number) {
    return getAudioContext().currentTime + Math.max(0, time - performance.now()) / 1000;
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

    const source = context.createBufferSource();
    source.buffer = getBuffer(sample);
    source.playbackRate.value = 2 ** ((key - sample.rootKey) / 12);

    const gain = context.createGain();
    const level = sample.volume / 100 * (velocity / 127) ** 2; // Usual response to the velocity
    gain.gain.value = level;
    source.connect(gain).connect(master);
    source.start(time);

    const voice: Voice = {
        stop: stopTime => {
            stopTime = Math.max(stopTime, context.currentTime);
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
    voices.add(voice);
    source.onended = () => {
        voices.delete(voice);
        gain.disconnect();
    };
    return voice;
}

export function stopSamples() {
    voices.forEach(voice => voice.stop(0));
}

export async function previewSample(id: string, key: number, velocity: number, seconds: number | null = null) {
    await resumeAudio();
    stopSamples();
    const voice = startSample(id, key, velocity, context.currentTime);
    if (seconds)
        voice?.stop(context.currentTime + seconds);
}

function getBuffer(sample: Sample) {
    let buffer = buffers.get(sample.id);
    if (!buffer) {
        buffer = context.createBuffer(sample.channels.length, sample.channels[0].length, sample.sampleRate);
        sample.channels.forEach((channel, i) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, i));
        buffers.set(sample.id, buffer);
    }
    return buffer;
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

export async function updateSample(info: SampleInfo) {
    const sample = { ...samples.get(info.id), ...info };
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
}

export async function deleteSample(id: string) {
    await execute('readwrite', store => store.delete(id));
    samples.delete(id);
    buffers.delete(id);
}

function getInfo({ id, name, rootKey, volume }: Sample): SampleInfo {
    return { id, name, rootKey, volume };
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
