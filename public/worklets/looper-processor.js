const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const param = (params, name, fallback) => {
    const values = params[name];
    return values && values.length > 0 ? finite(values[0] ?? fallback, fallback) : fallback;
};
// Mantener sincronizado con src/audio/extensions/config.ts (MAX_LOOP_SECONDS).
const MAX_LOOP_SECONDS = 20;
const MAX_BUFFER_CHANNELS = 2;
function clampSample(value) {
    return Math.max(-1, Math.min(1, value));
}
class LooperProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
        return [
            { name: 'level', defaultValue: 0.8, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        ];
    }
    maxFrames = Math.max(1, Math.floor(sampleRate * MAX_LOOP_SECONDS));
    buffers = [];
    mode = 'idle';
    loopFrames = 0;
    recordingFrames = 0;
    playhead = 0;
    progressCounter = 0;
    constructor() {
        super();
        this.port.onmessage = (event) => {
            this.handleMessage(event.data);
        };
    }
    ensureBuffers() {
        if (this.buffers.length === MAX_BUFFER_CHANNELS)
            return;
        this.buffers = Array.from({ length: MAX_BUFFER_CHANNELS }, () => new Float32Array(this.maxFrames));
    }
    postState() {
        this.port.postMessage({
            type: 'state',
            mode: this.mode,
            loopDurationSec: this.loopFrames / sampleRate,
        });
    }
    postProgress() {
        const progress = this.mode === 'recording'
            ? Math.min(1, this.recordingFrames / this.maxFrames)
            : this.loopFrames > 0
                ? this.playhead / this.loopFrames
                : 0;
        this.port.postMessage({ type: 'progress', progress });
    }
    finishRecording() {
        if (this.recordingFrames > 0) {
            this.loopFrames = Math.min(this.recordingFrames, this.maxFrames);
            this.mode = 'playing';
            this.playhead = 0;
        }
        else {
            this.mode = 'idle';
            this.loopFrames = 0;
            this.playhead = 0;
        }
        this.postState();
        this.postProgress();
    }
    handleMessage(data) {
        if (!data || typeof data !== 'object')
            return;
        const command = data;
        switch (command.type) {
            case 'record':
                if (this.mode === 'recording')
                    return;
                this.ensureBuffers();
                this.mode = 'recording';
                this.recordingFrames = 0;
                this.loopFrames = 0;
                this.playhead = 0;
                this.progressCounter = 0;
                this.postState();
                break;
            case 'stop':
                if (this.mode === 'recording') {
                    this.finishRecording();
                }
                else if (this.mode === 'overdubbing' || this.mode === 'playing') {
                    // Detener reproducción conserva el loop grabado para poder reanudarlo.
                    this.mode = 'idle';
                    this.playhead = 0;
                    this.postState();
                    this.postProgress();
                }
                break;
            case 'play':
                if (this.loopFrames > 0 && this.mode !== 'recording') {
                    this.mode = 'playing';
                    this.playhead = 0;
                    this.postState();
                    this.postProgress();
                }
                break;
            case 'overdub':
                if (this.loopFrames > 0 && this.mode !== 'recording') {
                    this.mode = 'overdubbing';
                    if (this.playhead >= this.loopFrames)
                        this.playhead = 0;
                    this.postState();
                }
                break;
            case 'clear':
                this.mode = 'idle';
                this.loopFrames = 0;
                this.recordingFrames = 0;
                this.playhead = 0;
                this.postState();
                this.postProgress();
                break;
            default:
                break;
        }
    }
    process(inputs, outputs, parameters) {
        const output = outputs[0];
        if (!output || output.length === 0)
            return true;
        const input = inputs[0] ?? [];
        const level = Math.max(0, Math.min(1, param(parameters, 'level', 0.8)));
        const frames = output[0]?.length ?? 0;
        const inputChannels = input.length;
        const modesCanPlay = this.mode === 'playing' || this.mode === 'overdubbing';
        for (let i = 0; i < frames; i += 1) {
            const loopFrames = this.loopFrames;
            const playhead = this.playhead;
            const recordingFrames = this.recordingFrames;
            for (let channel = 0; channel < output.length; channel += 1) {
                const target = output[channel];
                if (!target)
                    continue;
                const source = inputChannels > 0
                    ? input[Math.min(channel, inputChannels - 1)]
                    : undefined;
                const live = finite(source?.[i] ?? 0, 0);
                const buffer = this.buffers[Math.min(channel, MAX_BUFFER_CHANNELS - 1)];
                let loopSample = 0;
                if (modesCanPlay && buffer && loopFrames > 0) {
                    loopSample = finite(buffer[playhead] ?? 0, 0);
                }
                if (this.mode === 'playing' || this.mode === 'overdubbing') {
                    target[i] = live + loopSample * level;
                }
                else {
                    target[i] = live;
                }
                if (buffer) {
                    if (this.mode === 'recording' && recordingFrames < this.maxFrames) {
                        buffer[recordingFrames] = clampSample(live);
                    }
                    else if (this.mode === 'overdubbing' && loopFrames > 0) {
                        buffer[playhead] = clampSample(loopSample + live);
                    }
                }
            }
            if (this.mode === 'recording') {
                this.recordingFrames += 1;
            }
            else if (this.mode === 'playing' || this.mode === 'overdubbing') {
                if (this.loopFrames > 0) {
                    this.playhead += 1;
                    if (this.playhead >= this.loopFrames)
                        this.playhead = 0;
                }
            }
        }
        if (this.mode === 'recording' && this.recordingFrames >= this.maxFrames) {
            this.recordingFrames = this.maxFrames;
            this.finishRecording();
        }
        this.progressCounter += frames;
        if (this.progressCounter >= sampleRate / 10) {
            this.progressCounter = 0;
            if (this.mode !== 'idle')
                this.postProgress();
        }
        return true;
    }
}
registerProcessor('guitarverse-looper', LooperProcessor);
export {};
