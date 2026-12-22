type WorkletParameters = Record<string, Float32Array>;

interface WorkletProcessorLike {
  process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: WorkletParameters,
  ): boolean;
}

interface ParameterDescriptorLike {
  name: string;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  automationRate: 'a-rate' | 'k-rate';
}

interface WorkletMessagePort {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

declare class AudioWorkletProcessor {
  readonly port: WorkletMessagePort;
}

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(
  name: string,
  ctor: new () => WorkletProcessorLike,
): void;
