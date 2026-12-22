const finite = (value: number, fallback: number): number =>
  Number.isFinite(value) ? value : fallback;

const param = (params: WorkletParameters, name: string, fallback: number): number => {
  const values = params[name];
  return values && values.length > 0 ? finite(values[0] ?? fallback, fallback) : fallback;
};

interface ReverbState {
  combA: Float32Array;
  combB: Float32Array;
  allpass: Float32Array;
  indexA: number;
  indexB: number;
  indexAll: number;
}

class ReverbProcessor extends AudioWorkletProcessor implements WorkletProcessorLike {
  static get parameterDescriptors(): ParameterDescriptorLike[] {
    return [
      { name: 'decay', defaultValue: 0.55, minValue: 0, maxValue: 1, automationRate: 'a-rate' },
      { name: 'mix', defaultValue: 0.25, minValue: 0, maxValue: 1, automationRate: 'a-rate' },
    ];
  }

  private states: ReverbState[] = [];

  private stateFor(channelIndex: number): ReverbState {
    let state = this.states[channelIndex];
    if (!state) {
      const combLength = Math.max(64, Math.floor(sampleRate * 0.0297));
      const allLength = Math.max(32, Math.floor(sampleRate * 0.005));
      state = {
        combA: new Float32Array(combLength),
        combB: new Float32Array(Math.floor(combLength * 1.07)),
        allpass: new Float32Array(allLength),
        indexA: 0,
        indexB: 0,
        indexAll: 0,
      };
      this.states[channelIndex] = state;
    }
    return state;
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: WorkletParameters): boolean {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    if (!input || input.length === 0) {
      for (const channel of output) channel.fill(0);
      return true;
    }

    const decay = Math.min(0.98, Math.max(0, param(parameters, 'decay', 0.55)));
    const feedback = 0.7 + decay * 0.28;
    const mix = Math.min(1, Math.max(0, param(parameters, 'mix', 0.25)));
    const dryGain = 1 - mix;

    for (let channelIndex = 0; channelIndex < output.length; channelIndex += 1) {
      const source = input[Math.min(channelIndex, input.length - 1)] ?? new Float32Array(0);
      const target = output[channelIndex] ?? new Float32Array(0);
      const state = this.stateFor(channelIndex);

      for (let i = 0; i < target.length; i += 1) {
        const dry = finite(source[i] ?? 0, 0);

        const delayedA = state.combA[state.indexA] ?? 0;
        const combAOut = dry + feedback * delayedA;
        state.combA[state.indexA] = combAOut;
        state.indexA = (state.indexA + 1) % state.combA.length;

        const delayedB = state.combB[state.indexB] ?? 0;
        const combBOut = dry + feedback * delayedB;
        state.combB[state.indexB] = combBOut;
        state.indexB = (state.indexB + 1) % state.combB.length;

        const combMix = (combAOut + combBOut) * 0.5;
        const delayedAll = state.allpass[state.indexAll] ?? 0;
        const allOut = delayedAll - 0.5 * combMix;
        state.allpass[state.indexAll] = combMix + 0.5 * allOut;
        state.indexAll = (state.indexAll + 1) % state.allpass.length;

        target[i] = dry * dryGain + allOut * mix;
      }
    }
    return true;
  }
}

registerProcessor('guitarverse-reverb', ReverbProcessor);

export {};
