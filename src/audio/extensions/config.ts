import type {
  LooperState,
  MetronomeState,
  MidiState,
  RecordingState,
  TunerState,
} from '../../types';

export const MAX_LOOP_SECONDS = 20;
export const MAX_RECORDING_SECONDS = 300;
export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const ALLOWED_BEATS_PER_BAR = [2, 3, 4, 6] as const;
export const MIN_A4 = 430;
export const MAX_A4 = 450;

export const LOOPER_COMMAND_TYPES = ['record', 'stop', 'play', 'overdub', 'clear'] as const;

export function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function clampBpm(value: number): number {
  return Math.round(clampFinite(value, MIN_BPM, MAX_BPM, 100));
}

export function normalizeBeatsPerBar(value: number): number {
  if (!Number.isFinite(value)) return 4;
  const rounded = Math.round(value);
  return (ALLOWED_BEATS_PER_BAR as readonly number[]).includes(rounded) ? rounded : 4;
}

export function clampUnit(value: number, fallback: number): number {
  return clampFinite(value, 0, 1, fallback);
}

export function clampA4(value: number): number {
  return Math.round(clampFinite(value, MIN_A4, MAX_A4, 440));
}

export function clampLooperLevel(value: number): number {
  return clampUnit(value, 0.8);
}

export function midiCcToLinear(cc: number, min: number, max: number): number {
  const safe = clampFinite(cc, 0, 127, 0);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;
  return min + (safe / 127) * (max - min);
}

export function recordingSupported(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaStreamAudioDestinationNode !== 'undefined'
  );
}

export function midiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

export function defaultTunerState(): TunerState {
  return {
    active: false,
    a4: 440,
    frequency: 0,
    note: '',
    octave: null,
    cents: 0,
    confidence: 0,
  };
}

export function defaultMetronomeState(): MetronomeState {
  return { running: false, bpm: 100, beatsPerBar: 4, volume: 0.35, beat: -1 };
}

export function defaultLooperState(): LooperState {
  return { available: false, mode: 'idle', loopDurationSec: 0, progress: 0, level: 0.8 };
}

export function defaultRecordingState(available = recordingSupported()): RecordingState {
  return {
    available,
    recording: false,
    durationSec: 0,
    hasRecording: false,
    byteSize: 0,
    mimeType: null,
    maxDurationSec: MAX_RECORDING_SECONDS,
  };
}

export function defaultMidiState(supported = midiSupported()): MidiState {
  return {
    supported,
    enabled: false,
    inputs: [],
    selectedInputId: null,
    learning: null,
    mappings: [],
    lastMessage: null,
  };
}
