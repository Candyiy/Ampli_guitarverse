const finite = (value: number, fallback: number): number =>
  Number.isFinite(value) ? value : fallback;

const dbToGain = (db: number): number => Math.pow(10, finite(db, -40) / 20);

const param = (params: WorkletParameters, name: string, fallback: number): number => {
  const values = params[name];
  return values && values.length > 0 ? finite(values[0] ?? fallback, fallback) : fallback;
};

class GateProcessor extends AudioWorkletProcessor implements WorkletProcessorLike {
  static get parameterDescriptors(): ParameterDescriptorLike[] {
    return [
      { name: 'threshold', defaultValue: -45, minValue: -90, maxValue: 0, automationRate: 'a-rate' },
      { name: 'attack', defaultValue: 5, minValue: 0.1, maxValue: 100, automationRate: 'a-rate' },
      { name: 'release', defaultValue: 120, minValue: 1, maxValue: 500, automationRate: 'a-rate' },
    ];
  }

  private envelope = 0;
  private gain = 0;

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: WorkletParameters): boolean {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    if (!input || input.length === 0) {
      for (const channel of output) channel.fill(0);
      return true;
    }

    const threshold = dbToGain(param(parameters, 'threshold', -45));
    const attackMs = Math.max(0.1, param(parameters, 'attack', 5));
    const releaseMs = Math.max(1, param(parameters, 'release', 120));
    const attackCoef = Math.exp(-1 / ((attackMs / 1000) * sampleRate));
    const releaseCoef = Math.exp(-1 / ((releaseMs / 1000) * sampleRate));

    for (let channelIndex = 0; channelIndex < output.length; channelIndex += 1) {
      const source = input[Math.min(channelIndex, input.length - 1)] ?? new Float32Array(0);
      const target = output[channelIndex] ?? new Float32Array(0);
      for (let i = 0; i < target.length; i += 1) {
        const sample = finite(source[i] ?? 0, 0);
        const magnitude = Math.abs(sample);
        const coefficient = magnitude > this.envelope ? attackCoef : releaseCoef;
        this.envelope = magnitude + coefficient * (this.envelope - magnitude);
        const open = this.envelope > threshold ? 1 : 0;
        this.gain += (open - this.gain) * 0.02;
        target[i] = sample * this.gain;
      }
    }
    return true;
  }
}

registerProcessor('guitarverse-gate', GateProcessor);

export {};
