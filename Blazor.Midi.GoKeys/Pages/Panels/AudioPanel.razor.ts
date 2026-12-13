import { getFirstKey, resetFirstKey } from '../Home.razor.js';
import { createSample, getAudioContext, resumeAudio, type AudioTake } from './SampleList.razor.js';
import { downloadBlob } from './SettingsPanel.razor.js';

// All the audio stays here: only the state is sent to AudioPanel.razor.cs.
// The take is kept when the panel is closed, but not when the page is.

const MAX_SECONDS = 600; // The samples are in memory: about 23 MB per minute
const MIN_DB = -60;
const CLIP_LEVEL = 0.999;
const PREFERRED_INPUT = /go:?keys|roland/i;
const DEFAULT_KEY = 60;

interface Input { stream: MediaStream; source: MediaStreamAudioSourceNode; node: AudioWorkletNode; }
interface Take extends AudioTake { key: number; isDownloaded: boolean; }

let panel: HTMLElement | null = null;
let helper = null;
let context: AudioContext | null = null; // Set when an input is opened
let isWorkletLoaded = false;
let input: Input | null = null;
let openCount = 0;
let devices: { id: string, name: string }[] = [];
let error: string | null = null;

let chunks: Float32Array[][] | null = null; // Not null when recording
let recordedFrames = 0;
let onRecordingStopped: (() => void) | null = null;
let stopping: Promise<void> | null = null;
let take: Take | null = null;
let playback: AudioBufferSourceNode | null = null;

export function attach(element: HTMLElement, dotnetHelper) {
    panel = element;
    helper = dotnetHelper;
    navigator.mediaDevices?.addEventListener('devicechange', refreshDevices);
    drawTake();
}

export async function detach() {
    panel = null;
    helper = null;
    navigator.mediaDevices?.removeEventListener('devicechange', refreshDevices);
    stopPlaying();
    await stopRecording();

    // Not if the panel was opened again in the meantime
    if (!panel)
        closeInput();
}

// Without id, or if this input does not exist any more: the GO:KEYS if it is found, otherwise the default input
export async function openInput(deviceId: string | null) {
    await stopRecording();
    closeInput();
    error = null;
    const id = openCount;

    if (!navigator.mediaDevices) {
        error = 'This browser cannot record audio.';
        notify();
        return;
    }

    try {
        let stream = await getStream(deviceId);
        await refreshDevices();

        if (stream.getAudioTracks()[0].getSettings().deviceId !== deviceId) {
            const preferred = devices.find(d => PREFERRED_INPUT.test(d.name));
            if (preferred) {
                stopStream(stream);
                stream = await getStream(preferred.id);
            }
        }

        context = getAudioContext();
        await resumeAudio();
        if (!isWorkletLoaded) {
            await context.audioWorklet.addModule('./js/recorder-worklet.js');
            isWorkletLoaded = true;
        }

        // Another input was chosen, or the panel was closed
        if (id !== openCount || !panel) {
            stopStream(stream);
            return;
        }

        const source = context.createMediaStreamSource(stream);
        // Always stereo: a mono input is copied to both channels
        const node = new AudioWorkletNode(context, 'recorder', { channelCount: 2, channelCountMode: 'explicit' });
        node.port.onmessage = ({ data }) => onWorkletMessage(data);
        // Its output is silent: the keyboard is already heard directly. But it must be connected to run
        source.connect(node).connect(context.destination);
        stream.getAudioTracks()[0].onended = () => onInputLost();
        input = { stream, source, node };
    }
    catch (e) {
        console.error('🎙️ Audio input:', e);
        if (id !== openCount)
            return;
        error = e.name === 'NotAllowedError' ? 'The access to the audio input is blocked: allow the microphone for this site in your browser.'
            : e.name === 'NotFoundError' ? 'No audio input was found.'
            : `The audio input could not be opened: ${e.message}`;
    }
    notify();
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

async function refreshDevices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    devices = all
        // "communications" is only a Windows shortcut to one of the others
        .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications')
        .map((d, i) => ({ id: d.deviceId, name: d.label || `Input ${i + 1}` }));
    notify();
}

function stopStream(stream: MediaStream) {
    stream.getTracks().forEach(track => track.stop());
}

function closeInput() {
    openCount++;
    if (!input)
        return;

    input.node.port.onmessage = null;
    input.source.disconnect();
    input.node.disconnect();
    stopStream(input.stream);
    input = null;
    showLevel([0, 0]);
}

async function onInputLost() {
    await stopRecording();
    closeInput();
    error = 'The audio input was disconnected.';
    notify();
}

function onWorkletMessage(data) {
    if (data.type === 'stopped') {
        onRecordingStopped?.();
        return;
    }

    showLevel(data.peaks);

    if (chunks && data.channels) {
        chunks.push(data.channels);
        recordedFrames += data.channels[0].length;
        showTime(recordedFrames / context.sampleRate);
        if (recordedFrames >= MAX_SECONDS * context.sampleRate)
            stopRecording();
    }
}

export function startRecording() {
    if (!input || chunks)
        return;

    stopPlaying();
    take = null;
    chunks = [];
    recordedFrames = 0;
    resetFirstKey();
    resetClip();
    drawTake();
    input.node.port.postMessage('start');
    notify();
}

// Can be called again while stopping (panel closed, input lost): everybody waits for the same end
export async function stopRecording() {
    if (chunks)
        await (stopping ??= finishRecording());
}

async function finishRecording() {
    // Wait for the last samples
    await new Promise<void>(resolve => {
        onRecordingStopped = resolve;
        input.node.port.postMessage('stop');
    });
    onRecordingStopped = null;

    if (recordedFrames > 0) {
        take = { channels: [0, 1].map(joinChunks), sampleRate: context.sampleRate, key: getFirstKey() ?? DEFAULT_KEY, isDownloaded: false };
    }
    chunks = null;
    stopping = null;
    drawTake();
    notify();
}

function joinChunks(channel: number) {
    const samples = new Float32Array(recordedFrames);
    let offset = 0;
    for (const chunk of chunks) {
        samples.set(chunk[channel], offset);
        offset += chunk[channel].length;
    }
    return samples;
}

export function startPlaying() {
    if (!take || playback || chunks)
        return;

    const buffer = context.createBuffer(2, take.channels[0].length, take.sampleRate);
    take.channels.forEach((samples, i) => buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, i));

    const current = context.createBufferSource();
    current.buffer = buffer;
    current.connect(context.destination);
    current.onended = () => {
        if (playback === current)
            stopPlaying();
    };
    const startTime = context.currentTime;
    current.start();
    playback = current;

    const movePlayhead = () => {
        if (playback !== current)
            return;
        const time = Math.min(context.currentTime - startTime, buffer.duration);
        showTime(time);
        showPlayhead(time / buffer.duration);
        requestAnimationFrame(movePlayhead);
    };
    movePlayhead();
    notify();
}

export function stopPlaying() {
    if (!playback)
        return;

    const stopped = playback;
    playback = null;
    stopped.stop();
    stopped.disconnect();
    showPlayhead(null);
    showTime(getDuration());
    notify();
}

export function downloadTake(fileName: string) {
    if (!take)
        return;

    downloadBlob(fileName, encodeWav(take));
    take.isDownloaded = true;
    notify();
}

export async function createSampleFromTake(name: string) {
    return await createSample(take, name, take.key);
}

// PCM, 24 bits
function encodeWav({ channels, sampleRate }: Take) {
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

function getDuration() {
    return take ? take.channels[0].length / take.sampleRate : 0;
}

function notify() {
    helper?.invokeMethod('OnStateChanged', {
        isOpen: !!input,
        isRecording: !!chunks,
        isPlaying: !!playback,
        hasTake: !!take,
        isDownloaded: !!take?.isDownloaded,
        inputId: input?.stream.getAudioTracks()[0].getSettings().deviceId ?? null,
        inputs: devices,
        error
    });
}

// ---------- Display: too frequent to go through Blazor ----------

function showLevel(peaks: number[]) {
    panel?.querySelectorAll<HTMLElement>('.level-cover').forEach((cover, i) => {
        const db = 20 * Math.log10(Math.max(peaks[i], 1e-6));
        cover.style.width = `${Math.min(1, Math.max(0, db / MIN_DB)) * 100}%`;
        if (peaks[i] >= CLIP_LEVEL)
            cover.parentElement.classList.add('clipped');
    });
}

export function resetClip() {
    panel?.querySelectorAll('.clipped').forEach(e => e.classList.remove('clipped'));
}

function showTime(seconds: number) {
    const element = panel?.querySelector('.audio-time');
    if (!element)
        return;
    const tenths = Math.floor(seconds * 10);
    const pad = (value: number) => String(value).padStart(2, '0');
    element.textContent = `${pad(Math.floor(tenths / 600))}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}

function showPlayhead(position: number | null) {
    const element = panel?.querySelector<HTMLElement>('.playhead');
    if (!element)
        return;
    element.hidden = position === null;
    element.style.left = `${(position ?? 0) * 100}%`;
}

// One line per channel, from the lowest to the highest sample of each pixel
function drawTake() {
    const canvas = panel?.querySelector('canvas');
    if (!canvas)
        return;

    showTime(getDuration());
    canvas.width = canvas.clientWidth * devicePixelRatio;
    canvas.height = canvas.clientHeight * devicePixelRatio;
    if (!take)
        return;

    const graphics = canvas.getContext('2d');
    graphics.fillStyle = '#a0c4ff';
    const laneHeight = canvas.height / take.channels.length;

    take.channels.forEach((samples, channel) => {
        const middle = laneHeight * (channel + 0.5);
        const framesPerPixel = samples.length / canvas.width;
        for (let x = 0; x < canvas.width; x++) {
            const first = Math.floor(x * framesPerPixel);
            const last = Math.max(first + 1, Math.floor((x + 1) * framesPerPixel));
            let min = 0, max = 0;
            for (let i = first; i < last && i < samples.length; i++) {
                min = Math.min(min, samples[i]);
                max = Math.max(max, samples[i]);
            }
            graphics.fillRect(x, middle - max * laneHeight / 2, 1, Math.max(1, (max - min) * laneHeight / 2));
        }
    });
}

window.addEventListener('beforeunload', event => {
    if (chunks || (take && !take.isDownloaded))
        event.preventDefault(); // The browser asks for confirmation
});
