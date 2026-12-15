import { downloadBlob } from './SettingsPanel.razor.js';
const DATABASE = 'Blazor-Midi-GoKeys';
const STORE = 'samples';
const MAX_SECONDS = 30;
const MIN_PEAK = 0.001;
const START_LEVEL = 0.01;
const END_LEVEL = 0.003;
const PEAK = 0.9;
const FADE_IN = 0.002;
const FADE_OUT = 0.03;
const MASTER_GAIN = 0.5;
const LOOP_PREVIEW_SECONDS = 3;
const LOOP_SEARCH_SECONDS = 0.02;
const RENDER_STEP_SECONDS = 1;
const samples = new Map();
const buffers = new Map();
const voices = new Set();
let context = null;
let master = null;
let clockOffset = 0;
let clockMeasures = 0;
let isWorkletLoaded = false;
export function getAudioContext() {
    return context ??= new AudioContext();
}
export async function resumeAudio() {
    if (getAudioContext().state === 'running' && clockMeasures > 0)
        return;
    await Promise.race([context.resume(), wait(500)]);
    await wait(200);
    clockMeasures = 0;
    for (let i = 0; i < 10; i++) {
        syncClock();
        await wait(10);
    }
}
function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
export function getAudioLatency() {
    return getAudioContext().outputLatency || getAudioContext().baseLatency || 0;
}
export function syncClock() {
    const { contextTime, performanceTime } = getAudioContext().getOutputTimestamp();
    const offset = contextTime > 0
        ? performanceTime / 1000 - contextTime
        : performance.now() / 1000 - context.currentTime + getAudioLatency();
    if (Math.abs(offset - clockOffset) > 0.05)
        clockMeasures = 0;
    clockMeasures++;
    clockOffset += (offset - clockOffset) * Math.max(1 / clockMeasures, 0.05);
}
export function getSyncedTime(time) {
    return Math.max(context.currentTime, time / 1000 - clockOffset);
}
export function getProcessedTime(time) {
    return time / 1000 - clockOffset + getAudioLatency();
}
export function getLiveTime(time) {
    return getAudioContext().currentTime + Math.max(0, time - performance.now()) / 1000;
}
const PREFERRED_INPUT = /go:?keys|roland/i;
export async function getInputDevices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
        .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications')
        .map((d, i) => ({ id: d.deviceId, name: d.label || `Input ${i + 1}` }));
}
export async function openStream(deviceId) {
    let stream = await getStream(deviceId);
    if (stream.getAudioTracks()[0].getSettings().deviceId !== deviceId) {
        const preferred = (await getInputDevices()).find(d => PREFERRED_INPUT.test(d.name));
        if (preferred) {
            stopStream(stream);
            stream = await getStream(preferred.id);
        }
    }
    return stream;
}
async function getStream(deviceId) {
    const audio = {
        channelCount: { ideal: 2 },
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
export function stopStream(stream) {
    stream.getTracks().forEach(track => track.stop());
}
export async function connectRecorder(stream) {
    await resumeAudio();
    const context = getAudioContext();
    if (!isWorkletLoaded) {
        await context.audioWorklet.addModule('./js/recorder-worklet.js');
        isWorkletLoaded = true;
    }
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'recorder', { channelCount: 2, channelCountMode: 'explicit' });
    source.connect(node).connect(context.destination);
    return { stream, source, node };
}
export function closeRecorder({ stream, source, node }) {
    node.port.onmessage = null;
    source.disconnect();
    node.disconnect();
    stopStream(stream);
}
export function getInputLatency({ stream }) {
    const { latency } = stream.getAudioTracks()[0].getSettings();
    return latency || getAudioContext().baseLatency || 0;
}
export function getInputError(e) {
    return e?.name === 'NotAllowedError' ? 'The access to the audio input is blocked: allow the microphone for this site in your browser.'
        : e?.name === 'NotFoundError' ? 'No audio input was found.'
            : `The audio input could not be opened: ${e?.message}`;
}
export function startSample(id, key, velocity, time) {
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
function createVoice(target, destination, sample, key, velocity, time) {
    const source = target.createBufferSource();
    source.buffer = getBuffer(sample);
    source.playbackRate.value = 2 ** ((key - sample.rootKey) / 12);
    if (hasLoop(sample)) {
        source.loop = true;
        source.loopStart = sample.loopStart / sample.sampleRate;
        source.loopEnd = sample.loopEnd / sample.sampleRate;
    }
    const gain = target.createGain();
    const level = sample.volume / 100 * (velocity / 127) ** 2;
    gain.gain.value = level;
    source.connect(gain).connect(destination);
    source.start(time);
    const voice = {
        stop: stopTime => {
            stopTime = Math.max(stopTime, target.currentTime);
            if (stopTime <= time) {
                source.stop();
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
export async function previewSample(id, key, velocity, seconds = null) {
    await resumeAudio();
    stopSamples();
    if (!seconds && samples.has(id) && hasLoop(samples.get(id)))
        seconds = LOOP_PREVIEW_SECONDS;
    const voice = startSample(id, key, velocity, context.currentTime);
    if (seconds)
        voice?.stop(context.currentTime + seconds);
}
function hasLoop(sample) {
    return sample.isLooped && sample.loopEnd > sample.loopStart;
}
function getBuffer(sample) {
    let buffer = buffers.get(sample.id);
    if (!buffer) {
        buffer = new AudioBuffer({ numberOfChannels: sample.channels.length, length: sample.channels[0].length, sampleRate: sample.sampleRate });
        sample.channels.forEach((channel, i) => buffer.copyToChannel(channel, i));
        buffers.set(sample.id, buffer);
    }
    return buffer;
}
export async function renderSamples(notes, frameCount, sampleRate) {
    const offline = new OfflineAudioContext(2, Math.max(1, frameCount), sampleRate);
    const output = offline.createGain();
    output.gain.value = MASTER_GAIN;
    output.connect(offline.destination);
    const sorted = [...notes].sort((a, b) => a.start - b.start);
    let next = 0;
    const addVoices = (until) => {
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
export function preventClipping({ channels }) {
    let peak = 0;
    for (const samples of channels)
        for (let i = 0; i < samples.length; i++)
            peak = Math.max(peak, Math.abs(samples[i]));
    if (peak > 1)
        channels.forEach(samples => samples.forEach((value, i) => samples[i] = value / peak));
}
export function encodeWav({ channels, sampleRate }) {
    const bytesPerSample = 3;
    const frameSize = channels.length * bytesPerSample;
    const dataSize = channels[0].length * frameSize;
    const view = new DataView(new ArrayBuffer(44 + dataSize));
    const writeText = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    writeText(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeText(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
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
export async function loadSamples() {
    const saved = await execute('readonly', store => store.getAll());
    saved.forEach(sample => samples.set(sample.id, sample));
    return saved.map(getInfo);
}
export async function createSample(take, name, rootKey) {
    const audio = prepare(take);
    if (!audio)
        return { sample: null, isCut: false, error: 'The recording is silent.' };
    const sample = { id: crypto.randomUUID(), name, rootKey, volume: 100, channels: audio.channels, sampleRate: take.sampleRate };
    try {
        await execute('readwrite', store => store.put(sample));
    }
    catch (e) {
        console.error('🎙️ Sample:', e);
        return { sample: null, isCut: false, error: 'The sample could not be saved in this browser.' };
    }
    samples.set(sample.id, sample);
    navigator.storage?.persist?.();
    return { sample: getInfo(sample), isCut: audio.isCut, error: null };
}
export async function importSample({ frameCount, ...info }, audio, sampleRate) {
    const sample = { ...info, channels: [Float32Array.from(audio, value => (value << 24 >> 24) / 128)], sampleRate };
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
    navigator.storage?.persist?.();
}
export async function updateSample(info) {
    const previous = samples.get(info.id);
    const sample = { ...previous, ...info };
    const { loopStart, loopEnd } = getInfo(previous);
    if (hasLoop(sample) && (sample.loopStart !== loopStart || sample.loopEnd !== loopEnd))
        smoothLoop(sample);
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
    return getInfo(sample);
}
function smoothLoop(sample) {
    const start = findCrossing(sample, sample.loopStart);
    const end = findCrossing(sample, sample.loopEnd);
    if (end > start) {
        sample.loopStart = start;
        sample.loopEnd = end;
    }
}
function findCrossing({ channels: [audio], sampleRate }, frame) {
    const isCrossing = (i) => i > 0 && i < audio.length && audio[i - 1] < 0 && audio[i] >= 0;
    const maxDistance = Math.round(LOOP_SEARCH_SECONDS * sampleRate);
    for (let distance = 0; distance <= maxDistance; distance++) {
        if (isCrossing(frame - distance))
            return frame - distance;
        if (isCrossing(frame + distance))
            return frame + distance;
    }
    return frame;
}
export async function deleteSample(id) {
    await execute('readwrite', store => store.delete(id));
    samples.delete(id);
    buffers.delete(id);
}
function getInfo({ id, name, rootKey, volume, channels, isLooped = false, loopStart = 0, loopEnd = 0, module = null }) {
    return { id, name, rootKey, volume, frameCount: channels[0].length, isLooped, loopStart, loopEnd, module };
}
const GZIP_SIGNATURE = [0x1f, 0x8b];
const pendingAudio = new Map();
export async function exportSongFile(fileName, json) {
    const file = JSON.parse(json);
    for (const info of file.samples) {
        const { sampleRate, channels } = samples.get(info.id);
        Object.assign(info, { sampleRate, channels: channels.map(toBase64) });
    }
    const stream = new Blob([JSON.stringify(file)]).stream().pipeThrough(new CompressionStream('gzip'));
    downloadBlob(fileName, await new Response(stream).blob());
}
export async function readSongFile(inputId) {
    pendingAudio.clear();
    const file = document.getElementById(inputId)?.files?.[0];
    const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (!GZIP_SIGNATURE.every((value, i) => start[i] === value))
        return { isSongFile: false, json: null };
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
export async function importFileSample(fileId, info) {
    const audio = pendingAudio.get(fileId);
    if (!audio)
        return false;
    const { frameCount, ...settings } = info;
    const sample = { ...settings, ...audio };
    await execute('readwrite', store => store.put(sample));
    samples.set(sample.id, sample);
    navigator.storage?.persist?.();
    return true;
}
export function clearPendingAudio() {
    pendingAudio.clear();
}
function toBase64(channel) {
    const bytes = new Uint8Array(channel.buffer, channel.byteOffset, channel.byteLength);
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
}
function fromBase64(base64) {
    if (typeof base64 !== 'string')
        return new Float32Array(0);
    const text = atob(base64);
    const bytes = new Uint8Array(text.length - text.length % 4);
    for (let i = 0; i < bytes.length; i++)
        bytes[i] = text.charCodeAt(i);
    return new Float32Array(bytes.buffer);
}
function prepare({ channels, sampleRate }) {
    const [left, right = left] = channels;
    const getLevel = (i) => Math.max(Math.abs(left[i]), Math.abs(right[i]));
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
        channels: channels.map(samples => samples.slice(start, end).map((value, i, { length }) => value * PEAK / peak * Math.min(1, i / fadeIn, (length - 1 - i) / fadeOut)))
    };
}
async function execute(mode, action) {
    const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    try {
        return await new Promise((resolve, reject) => {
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
