/** Tipos canónicos del estudio. Ningún objeto aquí contiene AudioBuffer, track ni nodo de audio. */

export type SessionState =
  | 'disconnected'
  | 'connected'
  | 'monitoring'
  | 'error'
  | 'device-unavailable';

export type ModuleType =
  | 'noise-gate'
  | 'compressor'
  | 'overdrive'
  | 'distortion'
  | 'amp-clean'
  | 'amp-crunch'
  | 'amp-high-gain'
  | 'cabinet'
  | 'chorus'
  | 'delay'
  | 'reverb'
  | 'eq';

export type ParamValue = number | boolean | string;

export interface ParamSpec {
  name: string;
  type: 'number' | 'boolean' | 'enum';
  min?: number;
  max?: number;
  default: ParamValue;
  unit?: string;
  smoothMs?: number;
  options?: string[];
  /** Si falta en un preset antiguo, se completa con el valor por defecto. */
  optional?: boolean;
}

export interface ModuleState {
  id: string;
  type: ModuleType;
  enabled: boolean;
  params: Record<string, ParamValue>;
  resources?: { irId?: string };
}

export interface Chain {
  modules: ModuleState[];
  selectedModuleId: string | null;
}

export interface MasterState {
  levelDb: number;
  muted: boolean;
  limiterEnabled: boolean;
}

export interface DeviceSelection {
  inputId: string | null;
  channelIndex: number | null;
  outputId: string | null;
  sinkIdSupported: boolean;
}

export interface DeviceCapabilities {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  channelCount: number;
  sampleRate: number;
}

export interface MeterFrame {
  inputPeak: number;
  outputPeak: number;
  clipping: boolean;
}

export interface LatencyResult {
  ms: number;
  method: 'loopback';
  approximate: true;
}

export interface Notice {
  code: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
}

export interface EngineError {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface DeviceOption {
  id: string;
  label: string;
}

export interface IRResource {
  id: string;
  name: string;
  format: 'pcm-16' | 'pcm-24';
  channels: 1 | 2;
  durationSec: number;
  bytes: number;
  license: string;
  source: string;
  builtin: boolean;
  blob?: Blob;
}

export interface Preset {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  chain: Chain;
  master: MasterState;
  appMeta?: { version?: string };
}

export type LooperMode = 'idle' | 'recording' | 'playing' | 'overdubbing';

export type LooperAction = 'record' | 'stop' | 'play' | 'overdub' | 'clear' | 'setLevel';

export interface TunerState {
  active: boolean;
  a4: number;
  frequency: number;
  note: string;
  octave: number | null;
  cents: number;
  confidence: number;
}

export interface MetronomeState {
  running: boolean;
  bpm: number;
  beatsPerBar: number;
  volume: number;
  beat: number;
}

export interface LooperState {
  available: boolean;
  mode: LooperMode;
  loopDurationSec: number;
  progress: number;
  level: number;
}

export interface RecordingState {
  available: boolean;
  recording: boolean;
  durationSec: number;
  hasRecording: boolean;
  byteSize: number;
  mimeType: string | null;
  maxDurationSec: number;
}

export type MidiLearnTarget =
  | { kind: 'master' }
  | { kind: 'module'; moduleId: string; param: string };

export interface MidiLearnState {
  target: MidiLearnTarget;
  label: string;
}

export interface MidiMapping {
  id: string;
  inputId: string;
  channel: number;
  cc: number;
  target: MidiLearnTarget;
  label: string;
}

export interface MidiInputOption {
  id: string;
  name: string;
}

export interface MidiState {
  supported: boolean;
  enabled: boolean;
  inputs: MidiInputOption[];
  selectedInputId: string | null;
  learning: MidiLearnState | null;
  mappings: MidiMapping[];
  lastMessage: string | null;
}

export type MidiCommandPayload =
  | { action: 'enable' }
  | { action: 'disable' }
  | { action: 'selectInput'; inputId: string | null }
  | { action: 'learnStart'; target: MidiLearnTarget; label: string }
  | { action: 'learnCancel' }
  | { action: 'clearMappings' }
  | { action: 'removeMapping'; id: string };

export type EngineCommand =
  | { type: 'authorize'; payload: { inputId?: string; channelIndex?: number } }
  | { type: 'selectDevice'; payload: { inputId?: string; channelIndex?: number; outputId?: string | null } }
  | { type: 'startMonitoring'; payload: { levelDb: number } }
  | { type: 'stopMonitoring' }
  | { type: 'setMaster'; payload: { levelDb?: number; muted?: boolean } }
  | { type: 'mute' }
  | { type: 'addModule'; payload: { type: ModuleType; index?: number } }
  | { type: 'removeModule'; payload: { moduleId: string } }
  | { type: 'reorder'; payload: { orderedIds: string[] } }
  | { type: 'setParam'; payload: { moduleId: string; name: string; value: ParamValue } }
  | { type: 'setBypass'; payload: { moduleId: string; enabled: boolean } }
  | { type: 'loadPreset'; payload: { preset: Preset } }
  | { type: 'importIR'; payload: { blob: Blob; name: string; license: string; source: string } }
  | { type: 'runLoopback' }
  | { type: 'setTuner'; payload: { active?: boolean; a4?: number } }
  | {
      type: 'setMetronome';
      payload: { running?: boolean; bpm?: number; beatsPerBar?: number; volume?: number };
    }
  | { type: 'looper'; payload: { action: LooperAction; level?: number } }
  | { type: 'recording'; payload: { action: 'start' | 'stop' | 'download' | 'discard' } }
  | { type: 'midi'; payload: MidiCommandPayload }
  | { type: 'disconnect' };

export type EngineEvent =
  | { type: 'sessionState'; payload: { state: SessionState; reason?: string } }
  | { type: 'deviceCapabilities'; payload: DeviceCapabilities }
  | { type: 'deviceSelection'; payload: DeviceSelection }
  | { type: 'masterState'; payload: MasterState }
  | { type: 'chainChanged'; payload: { orderedIds: string[]; modules: ModuleState[] } }
  | { type: 'moduleState'; payload: { moduleId: string; params: Record<string, ParamValue>; enabled: boolean } }
  | { type: 'meters'; payload: MeterFrame }
  | { type: 'latencyResult'; payload: LatencyResult }
  | { type: 'resourcesChanged'; payload: { irs: IRResource[] } }
  | { type: 'notice'; payload: Notice }
  | { type: 'error'; payload: EngineError }
  | { type: 'tunerState'; payload: TunerState }
  | { type: 'metronomeState'; payload: MetronomeState }
  | { type: 'looperState'; payload: LooperState }
  | { type: 'recordingState'; payload: RecordingState }
  | { type: 'midiState'; payload: MidiState }
  | { type: 'resourcesReleased' };

export type EngineEventHandler = (event: EngineEvent) => void;
