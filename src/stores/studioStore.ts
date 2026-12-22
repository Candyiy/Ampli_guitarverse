import { create } from 'zustand';
import type {
  Chain,
  DeviceCapabilities,
  DeviceOption,
  DeviceSelection,
  EngineError,
  EngineEvent,
  IRResource,
  LatencyResult,
  LooperAction,
  LooperState,
  MasterState,
  MetronomeState,
  MeterFrame,
  MidiLearnTarget,
  MidiState,
  ModuleType,
  Notice,
  ParamValue,
  Preset,
  RecordingState,
  SessionState,
  TunerState,
} from '../types';
import { AudioEngine } from '../audio/engine/AudioEngine';
import { CommandBus } from '../audio/engine/CommandBus';
import { initialSelection } from '../audio/devices/deviceSelection';
import { SAFE_MASTER_DB } from '../audio/dsp/safety';
import { BUILTIN_IRS } from '../audio/cabinets/irCatalog';
import {
  defaultLooperState,
  defaultMetronomeState,
  defaultMidiState,
  defaultRecordingState,
  defaultTunerState,
} from '../audio/extensions/config';
import { deletePresetById, listPresets, savePreset } from '../persistence/account';
import { PresetValidationError, validatePresetObject } from '../presets/schema';
import {
  createPreset,
  parsePresetJson,
  serializePreset,
} from '../presets/importExport';

interface StudioState {
  session: SessionState;
  reason: string | undefined;
  inputDevices: DeviceOption[];
  outputDevices: DeviceOption[];
  selection: DeviceSelection;
  capabilities: DeviceCapabilities | null;
  master: MasterState;
  meters: MeterFrame;
  notices: Notice[];
  error: EngineError | null;
  latency: LatencyResult | null;
  chain: Chain;
  irResources: IRResource[];
  presets: Preset[];
  selectedPresetId: string | null;
  tuner: TunerState;
  metronome: MetronomeState;
  looper: LooperState;
  recording: RecordingState;
  midi: MidiState;

  refreshDevices: () => Promise<void>;
  authorize: (payload?: { inputId?: string; channelIndex?: number }) => void;
  selectDevice: (payload: {
    inputId?: string;
    channelIndex?: number;
    outputId?: string | null;
  }) => void;
  startMonitoring: () => void;
  stopMonitoring: () => void;
  setMaster: (payload: { levelDb?: number; muted?: boolean }) => void;
  mute: () => void;
  disconnect: () => void;
  runLoopback: () => void;
  addModule: (type: ModuleType, index?: number) => void;
  removeModule: (moduleId: string) => void;
  reorderModules: (orderedIds: string[]) => void;
  setParam: (moduleId: string, name: string, value: ParamValue) => void;
  setBypass: (moduleId: string, enabled: boolean) => void;
  selectModule: (moduleId: string | null) => void;
  importIr: (file: File) => void;
  loadPresets: () => Promise<void>;
  saveCurrentPreset: (name: string) => Promise<boolean>;
  updatePreset: (id: string) => Promise<void>;
  loadPreset: (id: string) => void;
  deletePreset: (id: string) => Promise<void>;
  duplicatePreset: (id: string) => Promise<void>;
  renamePreset: (id: string, name: string) => Promise<void>;
  exportPresetJson: (id: string) => string | null;
  importPresetJson: (text: string) => Promise<boolean>;
  setTuner: (payload: { active?: boolean; a4?: number }) => void;
  setMetronome: (payload: {
    running?: boolean;
    bpm?: number;
    beatsPerBar?: number;
    volume?: number;
  }) => void;
  looperAction: (action: LooperAction, level?: number) => void;
  recordingAction: (action: 'start' | 'stop' | 'download' | 'discard') => void;
  enableMidi: () => void;
  disableMidi: () => void;
  selectMidiInput: (inputId: string | null) => void;
  startMidiLearn: (target: MidiLearnTarget, label: string) => void;
  cancelMidiLearn: () => void;
  removeMidiMapping: (id: string) => void;
  clearMidiMappings: () => void;
  dismissNotice: (index: number) => void;
  clearError: () => void;
}

let engine: AudioEngine | null = null;
let commandBus: CommandBus | null = null;

function getBus(): CommandBus {
  if (!commandBus) {
    commandBus = new CommandBus();
    commandBus.on(applyEngineEvent);
    engine = new AudioEngine(commandBus);
  }
  return commandBus;
}

function getEngine(): AudioEngine {
  getBus();
  return engine as AudioEngine;
}

function applyEngineEvent(event: EngineEvent): void {
  switch (event.type) {
    case 'sessionState':
      useStudioStore.setState({ session: event.payload.state, reason: event.payload.reason });
      break;
    case 'deviceCapabilities':
      useStudioStore.setState({ capabilities: event.payload });
      // Tras conceder permiso el navegador revela nombres e identificadores.
      void useStudioStore.getState().refreshDevices();
      break;
    case 'deviceSelection':
      useStudioStore.setState({ selection: event.payload });
      break;
    case 'masterState':
      useStudioStore.setState({ master: event.payload });
      break;
    case 'meters':
      useStudioStore.setState({ meters: event.payload });
      break;
    case 'latencyResult':
      useStudioStore.setState({ latency: event.payload });
      break;
    case 'chainChanged':
      useStudioStore.setState((state) => {
        const current = state.chain.selectedModuleId;
        const stillExists = event.payload.modules.some((module) => module.id === current);
        return {
          chain: {
            modules: event.payload.modules,
            selectedModuleId: stillExists ? current : event.payload.modules[0]?.id ?? null,
          },
        };
      });
      break;
    case 'moduleState':
      useStudioStore.setState((state) => ({
        chain: {
          ...state.chain,
          modules: state.chain.modules.map((module) =>
            module.id === event.payload.moduleId
              ? { ...module, params: event.payload.params, enabled: event.payload.enabled }
              : module,
          ),
        },
      }));
      break;
    case 'notice':
      useStudioStore.setState((state) => ({
        notices: [...state.notices, event.payload].slice(-5),
      }));
      break;
    case 'error':
      useStudioStore.setState({ error: event.payload });
      break;
    case 'resourcesChanged':
      useStudioStore.setState({ irResources: event.payload.irs });
      break;
    case 'tunerState':
      useStudioStore.setState({ tuner: event.payload });
      break;
    case 'metronomeState':
      useStudioStore.setState({ metronome: event.payload });
      break;
    case 'looperState':
      useStudioStore.setState({ looper: event.payload });
      break;
    case 'recordingState':
      useStudioStore.setState({ recording: event.payload });
      break;
    case 'midiState':
      useStudioStore.setState({ midi: event.payload });
      break;
    case 'resourcesReleased':
      break;
  }
}

function errorFrom(error: unknown, fallbackCode = 'PRESET_OPERATION_FAILED'): EngineError {
  if (error instanceof PresetValidationError) {
    return { code: error.code, message: error.message, recoverable: true };
  }
  return {
    code: fallbackCode,
    message: error instanceof Error ? error.message : String(error),
    recoverable: true,
  };
}

function newPresetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `00000000-0000-4000-8000-${Date.now().toString().padStart(12, '0').slice(-12)}`;
}

function ignoreIndexedDbUnavailable(error: unknown): boolean {
  return error instanceof Error && error.message === 'INDEXEDDB_UNAVAILABLE';
}

export const useStudioStore = create<StudioState>()((set, get) => ({
  session: 'disconnected',
  reason: undefined,
  inputDevices: [],
  outputDevices: [],
  selection: initialSelection(),
  capabilities: null,
  master: { levelDb: SAFE_MASTER_DB, muted: true, limiterEnabled: true },
  meters: { inputPeak: 0, outputPeak: 0, clipping: false },
  notices: [],
  error: null,
  latency: null,
  chain: { modules: [], selectedModuleId: null },
  irResources: BUILTIN_IRS.map((resource) => ({ ...resource })),
  presets: [],
  selectedPresetId: null,
  tuner: defaultTunerState(),
  metronome: defaultMetronomeState(),
  looper: defaultLooperState(),
  recording: defaultRecordingState(),
  midi: defaultMidiState(),

  refreshDevices: async () => {
    const instance = getEngine();
    const [inputDevices, outputDevices] = await Promise.all([
      instance.listInputs(),
      instance.listOutputs(),
    ]);
    set({ inputDevices, outputDevices });
  },

  authorize: (payload = {}) => {
    getBus().send({ type: 'authorize', payload });
  },

  selectDevice: (payload) => {
    getBus().send({ type: 'selectDevice', payload });
  },

  startMonitoring: () => {
    getBus().send({ type: 'startMonitoring', payload: { levelDb: get().master.levelDb } });
  },

  stopMonitoring: () => {
    getBus().send({ type: 'stopMonitoring' });
  },

  setMaster: (payload) => {
    getBus().send({ type: 'setMaster', payload });
  },

  mute: () => {
    getBus().send({ type: 'mute' });
  },

  disconnect: () => {
    getBus().send({ type: 'disconnect' });
    set({ latency: null });
  },

  runLoopback: () => {
    getBus().send({ type: 'runLoopback' });
  },

  addModule: (type, index) => {
    getBus().send({ type: 'addModule', payload: { type, index } });
  },

  removeModule: (moduleId) => {
    getBus().send({ type: 'removeModule', payload: { moduleId } });
  },

  reorderModules: (orderedIds) => {
    getBus().send({ type: 'reorder', payload: { orderedIds } });
  },

  setParam: (moduleId, name, value) => {
    getBus().send({ type: 'setParam', payload: { moduleId, name, value } });
  },

  setBypass: (moduleId, enabled) => {
    getBus().send({ type: 'setBypass', payload: { moduleId, enabled } });
  },

  selectModule: (moduleId) => {
    set((state) => ({ chain: { ...state.chain, selectedModuleId: moduleId } }));
  },

  importIr: (file) => {
    getBus().send({
      type: 'importIR',
      payload: {
        blob: file,
        name: file.name.replace(/\.wav$/i, ''),
        license: 'Licencia declarada por el usuario',
        source: `Archivo local: ${file.name}`,
      },
    });
  },

  loadPresets: async () => {
    try {
      const presets = await listPresets();
      presets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      set({ presets });
    } catch (error) {
      if (!ignoreIndexedDbUnavailable(error)) {
        set({ error: errorFrom(error, 'PRESET_LIST_FAILED') });
      }
    }
  },

  saveCurrentPreset: async (name) => {
    try {
      const preset = createPreset(name, get().chain, get().master);
      await savePreset(preset);
      set((state) => ({
        presets: [preset, ...state.presets.filter((item) => item.id !== preset.id)],
        selectedPresetId: preset.id,
        error: null,
      }));
      return true;
    } catch (error) {
      set({ error: errorFrom(error) });
      return false;
    }
  },

  updatePreset: async (id) => {
    const existing = get().presets.find((preset) => preset.id === id);
    if (!existing) return;
    const candidate: Preset = {
      ...existing,
      chain: get().chain,
      master: get().master,
      updatedAt: new Date().toISOString(),
    };
    try {
      const { preset } = validatePresetObject(candidate, { strict: true });
      await savePreset(preset);
      set((state) => ({
        presets: state.presets.map((item) => (item.id === id ? preset : item)),
        error: null,
      }));
    } catch (error) {
      set({ error: errorFrom(error) });
    }
  },

  loadPreset: (id) => {
    const preset = get().presets.find((item) => item.id === id);
    if (!preset) return;
    getBus().send({ type: 'loadPreset', payload: { preset } });
    set({ selectedPresetId: id, error: null });
  },

  deletePreset: async (id) => {
    try {
      await deletePresetById(id);
      set((state) => ({
        presets: state.presets.filter((preset) => preset.id !== id),
        selectedPresetId: state.selectedPresetId === id ? null : state.selectedPresetId,
        error: null,
      }));
    } catch (error) {
      set({ error: errorFrom(error, 'PRESET_DELETE_FAILED') });
    }
  },

  duplicatePreset: async (id) => {
    const source = get().presets.find((preset) => preset.id === id);
    if (!source) return;
    try {
      const copy = createPreset(`${source.name} copia`.slice(0, 60), source.chain, source.master);
      await savePreset(copy);
      set((state) => ({
        presets: [copy, ...state.presets],
        selectedPresetId: copy.id,
        error: null,
      }));
    } catch (error) {
      set({ error: errorFrom(error, 'PRESET_DUPLICATE_FAILED') });
    }
  },

  renamePreset: async (id, name) => {
    const existing = get().presets.find((preset) => preset.id === id);
    if (!existing) return;
    const candidate: Preset = {
      ...existing,
      name,
      updatedAt: new Date().toISOString(),
    };
    try {
      const { preset } = validatePresetObject(candidate, { strict: true });
      await savePreset(preset);
      set((state) => ({
        presets: state.presets.map((item) => (item.id === id ? preset : item)),
        error: null,
      }));
    } catch (error) {
      set({ error: errorFrom(error) });
    }
  },

  exportPresetJson: (id) => {
    const preset = get().presets.find((item) => item.id === id);
    if (!preset) return null;
    try {
      return serializePreset(preset);
    } catch (error) {
      set({ error: errorFrom(error, 'PRESET_EXPORT_FAILED') });
      return null;
    }
  },

  importPresetJson: async (text) => {
    const result = parsePresetJson(text);
    if (!result.ok) {
      set({
        error: {
          code: result.error.code,
          message: result.error.message,
          recoverable: true,
        },
      });
      return false;
    }

    let preset = result.preset;
    if (get().presets.some((item) => item.id === preset.id)) {
      const now = new Date().toISOString();
      preset = { ...preset, id: newPresetId(), createdAt: now, updatedAt: now };
    }

    try {
      const { preset: canonical } = validatePresetObject(preset, { strict: true });
      await savePreset(canonical);
      const importedNotice: Notice = {
        code: 'PRESET_IMPORTED',
        message: `Preset "${canonical.name}" importado correctamente.`,
        severity: 'info',
      };
      const warningNotice: Notice | null =
        result.warnings.length > 0
          ? {
              code: 'PRESET_IMPORT_WARNINGS',
              message: `Se ignoraron ${result.warnings.length} campo(s) desconocido(s) durante la importación.`,
              severity: 'warning',
            }
          : null;
      set((state) => ({
        presets: [canonical, ...state.presets.filter((item) => item.id !== canonical.id)],
        selectedPresetId: canonical.id,
        error: null,
        notices: [
          ...state.notices,
          importedNotice,
          ...(warningNotice ? [warningNotice] : []),
        ].slice(-5),
      }));
      return true;
    } catch (error) {
      set({ error: errorFrom(error, 'PRESET_IMPORT_FAILED') });
      return false;
    }
  },

  setTuner: (payload) => {
    getBus().send({ type: 'setTuner', payload });
  },

  setMetronome: (payload) => {
    getBus().send({ type: 'setMetronome', payload });
  },

  looperAction: (action, level) => {
    getBus().send({ type: 'looper', payload: { action, level } });
  },

  recordingAction: (action) => {
    getBus().send({ type: 'recording', payload: { action } });
  },

  enableMidi: () => {
    getBus().send({ type: 'midi', payload: { action: 'enable' } });
  },

  disableMidi: () => {
    getBus().send({ type: 'midi', payload: { action: 'disable' } });
  },

  selectMidiInput: (inputId) => {
    getBus().send({ type: 'midi', payload: { action: 'selectInput', inputId } });
  },

  startMidiLearn: (target, label) => {
    getBus().send({ type: 'midi', payload: { action: 'learnStart', target, label } });
  },

  cancelMidiLearn: () => {
    getBus().send({ type: 'midi', payload: { action: 'learnCancel' } });
  },

  removeMidiMapping: (id) => {
    getBus().send({ type: 'midi', payload: { action: 'removeMapping', id } });
  },

  clearMidiMappings: () => {
    getBus().send({ type: 'midi', payload: { action: 'clearMappings' } });
  },

  dismissNotice: (index) => {
    set((state) => ({ notices: state.notices.filter((_, current) => current !== index) }));
  },

  clearError: () => set({ error: null }),
}));
