import { getFirstKey, resetFirstKey } from '../Home.razor.js';
import {
    closeRecorder, connectRecorder, createSample, encodeWav, getAudioContext, getInputDevices, getInputError, openStream,
    type AudioDevice, type AudioTake, type RecorderInput
} from './SampleList.razor.js';
import { downloadBlob } from './SettingsPanel.razor.js';

// All the audio stays here: only the state is sent to AudioPanel.razor.cs.
// The take is kept when the panel is closed, but not when the page is.

const MAX_SECONDS = 600; // The samples are in memory: about 23 MB per minute
const MIN_DB = -60;
const CLIP_LEVEL = 0.999;
const DEFAULT_KEY = 60;

interface Take extends AudioTake { key: number; isDownloaded: boolean; }

let panel: HTMLElement | null = null;
let helper = null;
let context: AudioContext | null = null; // Set when an input is opened
let input: RecorderInput | null = null;
let openCount = 0;
let devices: AudioDevice[] = [];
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
        const stream = await openStream(deviceId);
        await refreshDevices();
        const opened = await connectRecorder(stream);
        context = getAudioContext();

        // Another input was chosen, or the panel was closed
        if (id !== openCount || !panel) {
            closeRecorder(opened);
            return;
        }

        opened.node.port.onmessage = ({ data }) => onWorkletMessage(data);
        stream.getAudioTracks()[0].onended = () => onInputLost();
        input = opened;
    }
    catch (e) {
        console.error('🎙️ Audio input:', e);
        if (id !== openCount)
            return;
        error = getInputError(e);
    }
    notify();
}

async function refreshDevices() {
    devices = await getInputDevices();
    notify();
}

function closeInput() {
    openCount++;
    if (!input)
        return;

    closeRecorder(input);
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
