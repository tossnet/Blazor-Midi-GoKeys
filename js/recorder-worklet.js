const CHUNK_FRAMES = 2048;
class RecorderProcessor extends AudioWorkletProcessor {
    isRecording = false;
    frames = 0;
    chunk = this.createChunk();
    startTime = null;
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
    process(inputs) {
        const [left, right] = inputs[0];
        if (!left)
            return true;
        if (this.isRecording && this.startTime === null)
            this.startTime = currentTime;
        this.chunk[0].set(left, this.frames);
        this.chunk[1].set(right, this.frames);
        this.frames += left.length;
        if (this.frames >= CHUNK_FRAMES)
            this.frames = this.flush();
        return true;
    }
    flush() {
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
    createChunk() {
        return [new Float32Array(CHUNK_FRAMES), new Float32Array(CHUNK_FRAMES)];
    }
}
registerProcessor('recorder', RecorderProcessor);
export {};
