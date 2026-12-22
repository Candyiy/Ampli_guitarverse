import type { ModuleState, ModuleType, ParamValue } from '../../types';

export interface DspModule {
  readonly id: string;
  readonly type: ModuleType;
  readonly input: AudioNode;
  readonly output: AudioNode;
  setParam(name: string, value: ParamValue): void;
  setBypass(enabled: boolean): void;
  getState(): ModuleState;
  dispose(): void;
}
