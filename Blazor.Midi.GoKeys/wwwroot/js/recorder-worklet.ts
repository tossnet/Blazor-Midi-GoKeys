// Runs in the audio thread, loaded by SampleList.razor.ts. Not in the DOM types of TypeScript:
declare class AudioWorkletProcessor { port: MessagePort; }
declare function registerProcessor(name: string, processor: any): void;
declare const currentTime: number;

const CHUNK_FRAMES = 2048;

// Sends the level of the input all the time, and the samples only when recording.
// With the samples: the context time of the first frame of the recording (startTime), to place it in time
class RecorderProcessor extends AudioWorkletProcessor {
    private isRecording = false;
    private frames = 0;
    private chunk = this.createChunk();
    private startTime: number | null = null;

    constructor() {
        super();
        this.port.onmessage = ({ data }) => {
            this.frames = data === 'stop' ? this.flush() : 0;
            this.isRecording = data === 'start';
            this.startTime = null;
            if (data === 'stop')
                this.port.postMessage({ type: 'stopped' });
        };
    }

    process(inputs: Float32Array[][]) {
        const [left, right] = inputs[0];
        if (!left)
            return true; // The input is not started yet

        if (this.isRecording && this.startTime === null)
            this.startTime = currentTime;

        // The size of a chunk is a multiple of the size of a block (128)
        this.chunk[0].set(left, this.frames);
        this.chunk[1].set(right, this.frames);
        this.frames += left.length;

        if (this.frames >= CHUNK_FRAMES)
            this.frames = this.flush();

        return true;
    }

    private flush() {
        const peaks = this.chunk.map(samples => {
            let peak = 0;
            for (let i = 0; i < this.frames; i++)
                peak = Math.max(peak, Math.abs(samples[i]));
            return peak;
        });
        const channels = this.isRecording && this.frames > 0 ? this.chunk.map(samples => samples.slice(0, this.frames)) : null;
        const startTime = channels ? this.startTime : null;
        this.port.postMessage({ type: 'audio', peaks, channels, startTime }, channels ? channels.map(samples => samples.buffer) : []);
        return 0;
    }

    private createChunk() {
        return [new Float32Array(CHUNK_FRAMES), new Float32Array(CHUNK_FRAMES)];
    }
}

registerProcessor('recorder', RecorderProcessor);

export { };
