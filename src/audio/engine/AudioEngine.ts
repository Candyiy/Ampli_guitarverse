import type {
  DeviceCapabilities,
  DeviceOption,
  DeviceSelection,
  EngineCommand,
  EngineEvent,
  LatencyResult,
  LooperAction,
  LooperState,
  MasterState,
  MetronomeState,
  MeterFrame,
  MidiCommandPayload,
  MidiInputOption,
  MidiLearnTarget,
  MidiMapping,
  MidiState,
  ModuleState,
  ModuleType,
  Notice,
  Preset,
  RecordingState,
  SessionState,
  TunerState,
} from '../../types';
import {
  selectOutputRoute,
  initialSelection,
  listAudioInputs,
  listAudioOutputs,
  readCapabilities,
  requestInput,
  routeInput,
  sinkIdSupported,
} from '../devices/deviceSelection';
import { IrLibrary } from '../cabinets/irLibrary';
import { BUILTIN_IRS, DEFAULT_IR_ID } from '../cabinets/irCatalog';
import { IrValidationError } from '../cabinets/irLoader';
import { listStoredIrs, saveStoredIr } from '../../persistence/indexedDb';
import { PresetValidationError, validatePresetObject } from '../../presets/schema';
import { clampMasterDb, masterGain, RAMP_SECONDS, SAFE_MASTER_DB } from '../dsp/safety';
import { detectPitch, frequencyToNote } from '../dsp/pitch';
import { ensureWorklets } from '../effects/workletRegistry';
import { PARAM_SPECS } from '../effects/paramSpecs';
import { createMidiMappingId } from '../midi/mappings';
import {
  clampA4,
  clampBpm,
  clampLooperLevel,
  clampUnit,
  defaultLooperState,
  defaultMetronomeState,
  defaultMidiState,
  defaultRecordingState,
  defaultTunerState,
  MAX_RECORDING_SECONDS,
  midiCcToLinear,
  midiSupported,
  normalizeBeatsPerBar,
  recordingSupported,
} from '../extensions/config';
import { CommandBus } from './CommandBus';
import { connectGraphOutput, createGraph, disposeGraph, type AudioGraph } from './GraphBuilder';
import { Looper } from './Looper';
import { ModuleChain } from './ModuleChain';

function peakOf(data: Float32Array): number {
  let peak = 0;
  for (let index = 0; index < data.length; index += 1) {
    const value = Math.abs(data[index] ?? 0);
    if (value > peak) peak = value;
  }
  return peak;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function friendlyError(error: unknown): string {
  const raw = messageOf(error);
  if (raw.includes('MEDIA_DEVICES_UNAVAILABLE')) {
    return 'Este navegador no expone dispositivos de audio. Usa Chrome o Edge en HTTPS o localhost.';
  }
  if (raw.includes('NotAllowedError') || raw.toLowerCase().includes('permission')) {
    return 'Permiso de captura denegado. Habilita el micrófono para este sitio y vuelve a intentarlo.';
  }
  if (/requested device not found|overconstrained/i.test(raw) || raw.includes('NotFoundError') || raw.includes('DevicesNotFoundError')) {
    return 'No se encontró ninguna entrada de audio compatible.';
  }
  if (raw.includes('AUDIO_CONTEXT_UNAVAILABLE')) {
    return 'La Web Audio API no está disponible en este navegador.';
  }
  return `No se pudo completar la operación de audio: ${raw}`;
}

export class AudioEngine {
  private readonly bus: CommandBus;
  private context: AudioContext | null = null;
  private graph: AudioGraph | null = null;
  private moduleChain: ModuleChain | null = null;
  private irLibrary: IrLibrary | null = null;
  private pendingModules: ModuleState[] | null = null;
  private restoringIrs: Promise<void> | null = null;
  private deviceChange: Promise<void> = Promise.resolve();
  private inputEpoch = 0;
  private stream: MediaStream | null = null;
  private inputSplitter: ChannelSplitterNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private currentTrack: MediaStreamTrack | null = null;
  private intentionalStop = false;
  private selection: DeviceSelection = initialSelection();
  private master: MasterState = {
    levelDb: SAFE_MASTER_DB,
    muted: true,
    limiterEnabled: true,
  };
  private session: SessionState = 'disconnected';
  private capabilities: DeviceCapabilities | null = null;
  private metersTimer: number | null = null;
  private loopbackTimer: number | null = null;
  private loopbackTimeout: number | null = null;
  private loopbackCleanup: (() => void) | null = null;
  private contextInit: Promise<AudioContext> | null = null;

  private tuner: TunerState = defaultTunerState();
  private tunerTimer: number | null = null;

  private metronome: MetronomeState = defaultMetronomeState();
  private metronomeGain: GainNode | null = null;
  private metronomeTimer: number | null = null;
  private metronomeUiTimers = new Set<number>();
  private metronomeOscillators = new Set<OscillatorNode>();
  private metronomeNextTime = 0;
  private metronomeNextBeat = 0;
  private metronomeRunId = 0;

  private looper: Looper | null = null;
  private looperState: LooperState = defaultLooperState();

  private recording: RecordingState = defaultRecordingState();
  private mediaRecorder: MediaRecorder | null = null;
  private recordingChunks: Blob[] = [];
  private recordingBlob: Blob | null = null;
  private recordingTimer: number | null = null;
  private recordingStartedAt = 0;
  private recordingDiscardOnStop = false;

  private midi: MidiState = defaultMidiState();
  private midiAccess: MIDIAccess | null = null;
  private midiMappings: MidiMapping[] = [];

  constructor(bus: CommandBus) {
    this.bus = bus;
    bus.bindEngine((command) => {
      void this.handle(command).catch((error) => {
        this.fail('COMMAND_FAILED', messageOf(error));
      });
    });
  }

  async listInputs(): Promise<DeviceOption[]> {
    try {
      return await listAudioInputs();
    } catch (error) {
      this.fail('DEVICES_UNAVAILABLE', friendlyError(error));
      return [];
    }
  }

  async listOutputs(): Promise<DeviceOption[]> {
    try {
      return await listAudioOutputs();
    } catch (error) {
      this.fail('DEVICES_UNAVAILABLE', friendlyError(error));
      return [];
    }
  }

  private emit(event: EngineEvent): void {
    this.bus.emit(event);
  }

  private emitNotice(code: string, message: string, severity: Notice['severity'] = 'info'): void {
    this.emit({ type: 'notice', payload: { code, message, severity } });
  }

  private fail(code: string, message: string, recoverable = true): void {
    this.emit({ type: 'error', payload: { code, message, recoverable } });
    if (!recoverable) {
      this.master = { ...this.master, muted: true };
      this.silenceImmediate();
      this.emitMaster();
      this.setSession('error', code);
    }
  }

  private setSession(state: SessionState, reason?: string): void {
    this.session = state;
    this.emit({ type: 'sessionState', payload: { state, reason } });
  }

  private emitSelection(): void {
    this.emit({ type: 'deviceSelection', payload: { ...this.selection } });
  }

  private emitCapabilities(): void {
    if (this.capabilities) {
      this.emit({ type: 'deviceCapabilities', payload: { ...this.capabilities } });
    }
  }

  private emitMaster(): void {
    this.emit({ type: 'masterState', payload: { ...this.master } });
  }

  private emitTuner(): void {
    this.emit({ type: 'tunerState', payload: { ...this.tuner } });
  }

  private emitMetronome(): void {
    this.emit({ type: 'metronomeState', payload: { ...this.metronome } });
  }

  private emitLooper(): void {
    this.emit({ type: 'looperState', payload: { ...this.looperState } });
  }

  private emitRecording(): void {
    this.emit({ type: 'recordingState', payload: { ...this.recording } });
  }

  private emitMidi(): void {
    this.emit({
      type: 'midiState',
      payload: {
        ...this.midi,
        inputs: this.midi.inputs.map((input) => ({ ...input })),
        mappings: this.midi.mappings.map((mapping) => ({ ...mapping })),
      },
    });
  }

  private ensureContext(): Promise<AudioContext> {
    if (this.context && this.graph) return Promise.resolve(this.context);
    if (this.contextInit) return this.contextInit;
    const init = this.createContext().finally(() => {
      if (this.contextInit === init) this.contextInit = null;
    });
    this.contextInit = init;
    return init;
  }

  private async createContext(): Promise<AudioContext> {
    const scope = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const ContextConstructor = scope.AudioContext ?? scope.webkitAudioContext;
    if (!ContextConstructor) {
      throw new Error('AUDIO_CONTEXT_UNAVAILABLE');
    }

    const epoch = this.inputEpoch;
    const context = new ContextConstructor({ latencyHint: 'interactive' });
    let workletError: string | null = null;
    try {
      await ensureWorklets(context);
    } catch (error) {
      workletError = messageOf(error);
    }

    if (epoch !== this.inputEpoch || this.context) {
      if (this.context !== context) void context.close().catch(() => undefined);
      throw new Error('INPUT_SUPERSEDED');
    }

    this.context = context;
    const graph = createGraph(context);
    this.graph = graph;
    this.applyLimiter();
    const irLibrary = new IrLibrary(context);
    this.irLibrary = irLibrary;
    this.restoringIrs = this.restoreStoredIrs(irLibrary);
    const initialModules = this.pendingModules ?? undefined;
    this.pendingModules = null;
    this.moduleChain = new ModuleChain(
      context,
      graph,
      {
        onChainChanged: (modules) => {
          this.emit({
            type: 'chainChanged',
            payload: { orderedIds: modules.map((module) => module.id), modules },
          });
        },
        onModuleState: (moduleId, params, enabled) => {
          this.emit({ type: 'moduleState', payload: { moduleId, params, enabled } });
        },
        onChainError: (error) => {
          this.emitNotice(
            'CHAIN_BUILD_FAILED',
            `No se pudo aplicar la cadena de efectos (${messageOf(error)}). Estás oyendo la señal seca; recarga la página o revisa que /worklets y /ir estén disponibles.`,
            'error',
          );
        },
      },
      irLibrary,
      initialModules,
    );

    try {
      this.looper = await Looper.create(context, graph, this.looperState.level, (state) => {
        if (this.context !== context) return;
        this.looperState = state;
        this.emitLooper();
      });
    } catch (error) {
      this.looper = null;
      this.looperState = {
        ...defaultLooperState(),
        level: this.looperState.level,
        available: false,
      };
      this.emitNotice(
        'LOOPER_UNAVAILABLE',
        `El looper no está disponible en esta sesión: ${messageOf(error)}`,
        'warning',
      );
    }

    if (workletError) {
      this.emitNotice(
        'WORKLETS_UNAVAILABLE',
        `No se pudieron cargar los AudioWorklets: ${workletError}`,
        'warning',
      );
    }

    const metronomeGain = context.createGain();
    metronomeGain.gain.value = clampUnit(this.metronome.volume, 0.35);
    metronomeGain.connect(graph.master);
    this.metronomeGain = metronomeGain;

    this.selection.sinkIdSupported = sinkIdSupported();
    this.emitSelection();
    this.emitLooper();
    return context;
  }

  private silenceImmediate(): void {
    const graph = this.graph;
    if (!graph) return;
    const now = graph.context.currentTime;
    graph.master.gain.cancelScheduledValues(now);
    graph.master.gain.setValueAtTime(0, now);
  }

  private applyLimiter(): void {
    const graph = this.graph;
    if (!graph) return;
    graph.limiter.ratio.value = this.master.limiterEnabled ? 12 : 1;
    graph.limiter.threshold.value = this.master.limiterEnabled ? -6 : 0;
  }

  private rampMaster(): void {
    const graph = this.graph;
    if (!graph) return;
    const now = graph.context.currentTime;
    const current = graph.master.gain.value;
    const target = this.master.muted ? 0 : masterGain(this.master.levelDb);
    graph.master.gain.cancelScheduledValues(now);
    graph.master.gain.setValueAtTime(current, now);
    graph.master.gain.linearRampToValueAtTime(target, now + RAMP_SECONDS);
  }

  private startMeters(): void {
    const graph = this.graph;
    if (!graph || this.metersTimer !== null) return;

    const inputBuffer = new Float32Array(graph.analyserInput.fftSize);
    const outputBuffer = new Float32Array(graph.analyserOutput.fftSize);

    this.metersTimer = window.setInterval(() => {
      const activeGraph = this.graph;
      if (!activeGraph) return;
      activeGraph.analyserInput.getFloatTimeDomainData(inputBuffer);
      activeGraph.analyserOutput.getFloatTimeDomainData(outputBuffer);
      const inputPeak = peakOf(inputBuffer);
      const outputPeak = peakOf(outputBuffer);
      const frame: MeterFrame = {
        inputPeak,
        outputPeak,
        clipping: inputPeak >= 0.99 || outputPeak >= 0.99,
      };
      this.emit({ type: 'meters', payload: frame });
    }, 60);
  }

  private stopMeters(): void {
    if (this.metersTimer !== null) {
      window.clearInterval(this.metersTimer);
      this.metersTimer = null;
    }
  }

  private attachTrackHandlers(track: MediaStreamTrack): void {
    this.currentTrack = track;
    track.addEventListener('ended', () => {
      if (this.intentionalStop || this.session === 'disconnected') return;
      this.stopTuner();
      this.stopMetronome();
      if (this.recording.recording) this.stopRecording(false);
      this.silenceImmediate();
      this.stopMeters();
      this.master = { ...this.master, muted: true };
      this.emitMaster();
      this.emitNotice(
        'DEVICE_LOST',
        'La entrada de audio se desconectó. La monitorización se ha detenido de forma segura.',
        'warning',
      );
      this.setSession('device-unavailable', 'INPUT_ENDED');
    });
  }

  private releaseStream(): void {
    this.intentionalStop = true;
    this.inputSplitter?.disconnect();
    this.inputSplitter = null;
    this.source?.disconnect();
    this.source = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.currentTrack = null;
    this.intentionalStop = false;
  }

  private isSuperseded(error: unknown): boolean {
    return error instanceof Error && error.message === 'INPUT_SUPERSEDED';
  }

  private queueDeviceChange(task: () => Promise<void>): Promise<void> {
    const run = this.deviceChange.then(task, task);
    this.deviceChange = run.catch(() => undefined);
    return run;
  }

  private async connectInput(options: { inputId?: string; channelIndex?: number | null }): Promise<void> {
    const context = this.context;
    const graph = this.graph;
    if (!context || !graph) throw new Error('AUDIO_CONTEXT_UNAVAILABLE');

    const epoch = this.inputEpoch;
    const stream = await requestInput({
      inputId: options.inputId,
      channelIndex: options.channelIndex,
    });
    if (epoch !== this.inputEpoch) {
      for (const track of stream.getTracks()) track.stop();
      throw new Error('INPUT_SUPERSEDED');
    }
    this.stream = stream;
    const track = this.stream.getAudioTracks()[0];
    if (!track) {
      for (const candidate of stream.getTracks()) candidate.stop();
      this.stream = null;
      throw new Error('NO_AUDIO_TRACK');
    }

    const channels = track.getSettings?.().channelCount;
    if (channels && (options.channelIndex ?? 0) >= channels) {
      this.releaseStream();
      throw new Error('El canal seleccionado no está disponible. Selecciona el canal 1.');
    }
    this.attachTrackHandlers(track);
    this.source = context.createMediaStreamSource(this.stream);
    this.inputSplitter = routeInput(this.source, graph.input, options.channelIndex);

    const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
    this.selection.inputId = settings.deviceId ?? options.inputId ?? null;
    this.selection.channelIndex = options.channelIndex ?? null;
    this.capabilities = readCapabilities(track, context.sampleRate);
    this.emitCapabilities();
  }

  private async handle(command: EngineCommand): Promise<void> {
    switch (command.type) {
      case 'authorize':
        await this.authorize(command.payload);
        break;
      case 'selectDevice':
        await this.queueDeviceChange(() => this.selectDevice(command.payload));
        break;
      case 'startMonitoring': {
        const epoch = this.inputEpoch;
        await this.deviceChange;
        if (epoch !== this.inputEpoch) break;
        await this.startMonitoring(command.payload.levelDb);
        break;
      }
      case 'stopMonitoring':
        this.stopMonitoring();
        break;
      case 'setMaster':
        this.setMaster(command.payload);
        break;
      case 'mute':
        this.mute();
        break;
      case 'runLoopback':
        await this.runLoopback();
        break;
      case 'disconnect':
        this.disconnect();
        break;
      case 'addModule':
        await this.addModule(command.payload.type, command.payload.index);
        break;
      case 'removeModule':
        await this.removeModule(command.payload.moduleId);
        break;
      case 'reorder':
        await this.reorderModules(command.payload.orderedIds);
        break;
      case 'setParam':
        this.moduleChain?.setParam(command.payload.moduleId, command.payload.name, command.payload.value);
        break;
      case 'setBypass':
        this.moduleChain?.setBypass(command.payload.moduleId, command.payload.enabled);
        break;
      case 'importIR':
        await this.importIr(
          command.payload.blob,
          command.payload.name,
          command.payload.license,
          command.payload.source,
        );
        break;
      case 'loadPreset':
        await this.loadPreset(command.payload.preset);
        break;
      case 'setTuner':
        this.setTuner(command.payload);
        break;
      case 'setMetronome':
        this.setMetronome(command.payload);
        break;
      case 'looper':
        this.handleLooperCommand(command.payload);
        break;
      case 'recording':
        this.handleRecordingCommand(command.payload);
        break;
      case 'midi':
        await this.handleMidiCommand(command.payload);
        break;
    }
  }

  private async addModule(type: ModuleType, index?: number): Promise<void> {
    if (!this.moduleChain) {
      this.emitNotice('NO_SESSION', 'Autoriza la entrada para editar la cadena.', 'warning');
      return;
    }
    try {
      await this.moduleChain.add(type, index);
    } catch (error) {
      const message = messageOf(error);
      if (message.startsWith('MODULE_NOT_AVAILABLE')) {
        this.emitNotice(
          'MODULE_NOT_AVAILABLE',
          'Ese módulo se habilita en una etapa posterior del plan.',
          'warning',
        );
      } else {
        this.fail('MODULE_ADD_FAILED', message);
      }
    }
  }

  private async removeModule(moduleId: string): Promise<void> {
    if (!this.moduleChain) return;
    try {
      await this.moduleChain.remove(moduleId);
    } catch (error) {
      this.fail('MODULE_REMOVE_FAILED', messageOf(error));
    }
  }

  private async reorderModules(orderedIds: string[]): Promise<void> {
    if (!this.moduleChain) return;
    try {
      await this.moduleChain.reorder(orderedIds);
    } catch (error) {
      this.emitNotice(
        'INVALID_REORDER',
        'No se pudo aplicar el nuevo orden de la cadena.',
        'warning',
      );
      this.fail('REORDER_FAILED', messageOf(error));
    }
  }

  private async restoreStoredIrs(library: IrLibrary): Promise<void> {
    try {
      const records = await listStoredIrs();
      let restored = false;
      for (const record of records) {
        try {
          await library.restore(record, record.blob);
          restored = true;
        } catch {
          // Una IR persistida corrupta se ignora sin bloquear la sesión.
        }
      }
      if (restored && this.irLibrary === library) {
        this.emit({ type: 'resourcesChanged', payload: { irs: library.list() } });
      }
    } catch {
      // IndexedDB no disponible: la sesión sigue funcionando en memoria.
    }
  }

  private emitChain(modules: ModuleState[]): void {
    this.emit({
      type: 'chainChanged',
      payload: { orderedIds: modules.map((module) => module.id), modules },
    });
  }

  private async loadPreset(preset: Preset): Promise<void> {
    let canonical: Preset;
    try {
      canonical = validatePresetObject(preset, { strict: true }).preset;
    } catch (error) {
      const code = error instanceof PresetValidationError ? error.code : 'PRESET_INVALID';
      this.emit({
        type: 'error',
        payload: { code, message: messageOf(error), recoverable: true },
      });
      return;
    }

    if (this.restoringIrs) {
      await this.restoringIrs;
    }

    const processed: ModuleState[] = canonical.chain.modules.map((module) => {
      if (module.type !== 'cabinet') return module;
      const irId = String(module.params.irId ?? DEFAULT_IR_ID);
      const available = this.irLibrary
        ? this.irLibrary.has(irId)
        : BUILTIN_IRS.some((resource) => resource.id === irId);
      if (available) return module;
      this.emitNotice(
        'MISSING_RESOURCE',
        `La IR "${irId}" no está disponible; el gabinete se cargó en bypass.`,
        'warning',
      );
      return {
        ...module,
        enabled: false,
        params: { ...module.params, irId: DEFAULT_IR_ID },
      };
    });

    this.master = {
      levelDb: clampMasterDb(canonical.master.levelDb),
      muted: true,
      limiterEnabled: canonical.master.limiterEnabled,
    };
    this.silenceImmediate();
    this.applyLimiter();
    this.emitMaster();
    this.emitChain(processed);

    if (this.moduleChain) {
      await this.moduleChain.loadStates(processed);
    } else {
      this.pendingModules = processed;
    }

    this.emitNotice(
      'PRESET_LOADED',
      `Preset "${canonical.name}" cargado. La captura no se ha activado.`,
      'info',
    );
  }

  private async importIr(
    blob: Blob,
    name: string,
    license: string,
    source: string,
  ): Promise<void> {
    if (!this.irLibrary) {
      this.emitNotice('NO_SESSION', 'Autoriza la entrada antes de importar una IR.', 'warning');
      return;
    }
    try {
      const resource = await this.irLibrary.importIr(blob, name, license, source);
      try {
        await saveStoredIr({ ...resource, blob });
      } catch {
        this.emitNotice(
          'IR_PERSIST_FAILED',
          'La IR se importó, pero no se pudo guardar en IndexedDB.',
          'warning',
        );
      }
      this.emit({ type: 'resourcesChanged', payload: { irs: this.irLibrary.list() } });
      this.emitNotice(
        'IR_IMPORTED',
        `IR "${resource.name}" importada correctamente (${resource.durationSec.toFixed(2)} s).`,
        'info',
      );
    } catch (error) {
      const code = error instanceof IrValidationError ? error.code : 'IR_IMPORT_FAILED';
      this.emit({
        type: 'error',
        payload: { code, message: messageOf(error), recoverable: true },
      });
    }
  }

  private async authorize(payload: { inputId?: string; channelIndex?: number }): Promise<void> {
    try {
      const context = await this.ensureContext();
      if (!this.stream) {
        await this.connectInput({ inputId: payload.inputId, channelIndex: payload.channelIndex });
      }
      if (!this.context || !this.graph) return;
      this.silenceImmediate();
      this.emitSelection();
      this.emitMaster();
      this.startMeters();
      this.setSession('connected');
      await context.resume().catch(() => undefined);
    } catch (error) {
      if (this.isSuperseded(error)) return;
      this.fail('AUTHORIZE_FAILED', friendlyError(error), false);
    }
  }

  private async selectDevice(payload: {
    inputId?: string;
    channelIndex?: number;
    outputId?: string | null;
  }): Promise<void> {
    const graph = this.graph;
    if (!this.context || !graph) {
      this.emitNotice('NO_SESSION', 'Autoriza primero la entrada de audio.', 'warning');
      return;
    }

    try {
      const wasMonitoring = this.session === 'monitoring';
      if (wasMonitoring) this.silenceImmediate();

      if (payload.inputId !== undefined || payload.channelIndex !== undefined) {
        this.releaseStream();
        await this.connectInput({ inputId: payload.inputId, channelIndex: payload.channelIndex });
        if (!this.context || this.graph !== graph) return;
        this.emitNotice('INPUT_CHANGED', 'Entrada reconfigurada correctamente.', 'info');
      }

      if (payload.outputId !== undefined) {
        const route = await selectOutputRoute(graph.context, graph.outputElement, payload.outputId);
        if (!this.context || this.graph !== graph) return;
        if (route !== 'default') {
          this.selection.outputId = payload.outputId ?? null;
        } else {
          this.selection.outputId = null;
          this.emitNotice(
            'OUTPUT_FALLBACK',
            'La salida seleccionada no está disponible; se usa la salida del sistema.',
            'warning',
          );
        }
        connectGraphOutput(graph, route === 'element');
      }

      this.emitSelection();
      if (wasMonitoring && this.stream) {
        this.master.muted = false;
        this.rampMaster();
        this.emitMaster();
        this.setSession('monitoring');
      }
    } catch (error) {
      if (this.isSuperseded(error)) return;
      this.fail('SELECT_DEVICE_FAILED', friendlyError(error), false);
    }
  }

  private async startMonitoring(levelDb: number): Promise<void> {
    if (!this.stream || !this.context || !this.graph) {
      this.fail('NO_INPUT', 'Autoriza una entrada antes de activar la monitorización.', false);
      return;
    }

    try {
      await this.context.resume();
      if (!this.context || !this.graph) return;
      this.master.levelDb = clampMasterDb(levelDb);
      this.master.muted = false;
      this.rampMaster();
      this.emitMaster();
      this.startMeters();
      this.setSession('monitoring');
      this.emitNotice(
        'HEADPHONES',
        'Usa auriculares y un volumen bajo para evitar realimentación acústica.',
        'warning',
      );
    } catch (error) {
      this.fail('MONITORING_FAILED', friendlyError(error), false);
    }
  }

  private stopMonitoring(): void {
    if (this.session !== 'monitoring') return;
    this.silenceImmediate();
    this.master.muted = true;
    this.emitMaster();
    this.setSession('connected');
  }

  private setMaster(payload: { levelDb?: number; muted?: boolean }): void {
    if (payload.levelDb !== undefined) {
      this.master.levelDb = clampMasterDb(payload.levelDb);
    }
    if (payload.muted !== undefined) {
      this.master.muted = payload.muted;
    }
    if (this.master.muted) {
      this.silenceImmediate();
    } else {
      this.rampMaster();
    }
    this.emitMaster();
  }

  private mute(): void {
    this.master.muted = true;
    this.silenceImmediate();
    this.emitMaster();
  }

  private disconnect(): void {
    this.inputEpoch += 1;
    this.deviceChange = Promise.resolve();
    this.loopbackCleanup?.();
    this.silenceImmediate();
    this.stopMeters();
    this.stopTuner();
    this.tuner = {
      ...defaultTunerState(),
      a4: this.tuner.a4,
    };
    this.emitTuner();
    this.stopMetronomeScheduler();
    this.metronome = { ...this.metronome, running: false, beat: -1 };
    this.emitMetronome();
    this.abortRecording();
    this.looper?.dispose();
    this.looper = null;
    this.looperState = { ...defaultLooperState(), level: this.looperState.level };
    this.emitLooper();
    this.metronomeGain?.disconnect();
    this.metronomeGain = null;
    this.disableMidi(false);
    this.releaseStream();

    this.moduleChain?.dispose();
    this.moduleChain = null;
    this.irLibrary = null;
    this.restoringIrs = null;
    this.pendingModules = null;

    const graph = this.graph;
    if (graph) disposeGraph(graph);

    const context = this.context;
    this.context = null;
    this.graph = null;
    this.capabilities = null;
    this.selection = { ...initialSelection(), sinkIdSupported: sinkIdSupported() };

    if (context) {
      void context.close().catch(() => undefined);
    }

    this.setSession('disconnected');
    this.emitSelection();
    this.emitMaster();
    this.emit({ type: 'resourcesReleased' });
  }

  private setTuner(payload: { active?: boolean; a4?: number }): void {
    if (payload.a4 !== undefined) {
      this.tuner = { ...this.tuner, a4: clampA4(payload.a4) };
    }
    const wantsActive = payload.active ?? this.tuner.active;
    if (wantsActive) {
      if (!this.context || !this.graph) {
        this.emitNotice('NO_SESSION', 'Autoriza la entrada antes de usar el afinador.', 'warning');
        this.tuner = {
          ...this.tuner,
          active: false,
          frequency: 0,
          note: '',
          octave: null,
          cents: 0,
          confidence: 0,
        };
        this.emitTuner();
        return;
      }
      this.startTuner();
      this.emitTuner();
      return;
    }
    this.stopTuner();
    this.emitTuner();
  }

  private startTuner(): void {
    const graph = this.graph;
    if (!graph) return;
    this.tuner = { ...this.tuner, active: true };
    if (this.tunerTimer !== null) return;
    const buffer = new Float32Array(graph.analyserInput.fftSize);
    this.tunerTimer = window.setInterval(() => {
      const activeGraph = this.graph;
      if (!activeGraph || !this.tuner.active) return;
      activeGraph.analyserInput.getFloatTimeDomainData(buffer);
      const detected = detectPitch(buffer, activeGraph.context.sampleRate, {
        minHz: 70,
        maxHz: 1400,
        rmsThreshold: 0.004,
      });
      const reading = detected ? frequencyToNote(detected.frequency, this.tuner.a4) : null;
      if (!detected || !reading) {
        this.tuner = {
          ...this.tuner,
          active: true,
          frequency: 0,
          note: '',
          octave: null,
          cents: 0,
          confidence: 0,
        };
      } else {
        this.tuner = {
          ...this.tuner,
          active: true,
          frequency: detected.frequency,
          note: reading.note,
          octave: reading.octave,
          cents: reading.cents,
          confidence: detected.confidence,
        };
      }
      this.emitTuner();
    }, 100);
  }

  private stopTuner(): void {
    if (this.tunerTimer !== null) {
      window.clearInterval(this.tunerTimer);
      this.tunerTimer = null;
    }
    if (this.tuner.active) {
      this.tuner = {
        ...this.tuner,
        active: false,
        frequency: 0,
        note: '',
        octave: null,
        cents: 0,
        confidence: 0,
      };
      this.emitTuner();
    }
  }

  private setMetronome(payload: {
    running?: boolean;
    bpm?: number;
    beatsPerBar?: number;
    volume?: number;
  }): void {
    const next: MetronomeState = {
      ...this.metronome,
      bpm: payload.bpm !== undefined ? clampBpm(payload.bpm) : this.metronome.bpm,
      beatsPerBar:
        payload.beatsPerBar !== undefined
          ? normalizeBeatsPerBar(payload.beatsPerBar)
          : this.metronome.beatsPerBar,
      volume:
        payload.volume !== undefined
          ? clampUnit(payload.volume, 0.35)
          : this.metronome.volume,
    };
    const wasRunning = this.metronome.running;
    const shouldRun = payload.running !== undefined ? payload.running : wasRunning;

    if (shouldRun) {
      if (!this.context || !this.graph || !this.metronomeGain) {
        if (payload.running) {
          this.emitNotice('NO_SESSION', 'Autoriza la entrada antes de activar el metrónomo.', 'warning');
        }
        this.metronome = { ...next, running: false, beat: -1 };
        this.emitMetronome();
        return;
      }
      this.metronome = {
        ...next,
        running: true,
        beat: wasRunning ? this.metronome.beat : -1,
      };
      if (this.metronomeNextBeat >= this.metronome.beatsPerBar) this.metronomeNextBeat = 0;
      this.rampMetronomeVolume();
      if (!wasRunning) this.startMetronomeScheduler();
      this.emitMetronome();
      return;
    }

    if (wasRunning) this.stopMetronomeScheduler();
    this.metronome = { ...next, running: false, beat: -1 };
    this.emitMetronome();
  }

  private rampMetronomeVolume(): void {
    const context = this.context;
    const gain = this.metronomeGain;
    if (!context || !gain) return;
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(clampUnit(this.metronome.volume, 0.35), now + 0.01);
  }

  private stopMetronome(): void {
    this.stopMetronomeScheduler();
    if (this.metronome.running || this.metronome.beat !== -1) {
      this.metronome = { ...this.metronome, running: false, beat: -1 };
      this.emitMetronome();
    }
  }

  private startMetronomeScheduler(): void {
    const context = this.context;
    if (!context || this.metronomeTimer !== null) return;
    const runId = ++this.metronomeRunId;
    this.metronomeNextBeat = 0;
    this.metronomeNextTime = context.currentTime + 0.06;

    const tick = (): void => {
      const activeContext = this.context;
      if (
        runId !== this.metronomeRunId ||
        !this.metronome.running ||
        !activeContext
      ) {
        return;
      }
      const horizon = activeContext.currentTime + 0.12;
      let guard = 0;
      while (this.metronomeNextTime < horizon && guard < 32) {
        const accent = this.metronomeNextBeat === 0;
        const beat = this.metronomeNextBeat;
        this.scheduleMetronomeClick(this.metronomeNextTime, accent);
        const delay = Math.max(0, (this.metronomeNextTime - activeContext.currentTime) * 1000);
        const timerId = window.setTimeout(() => {
          this.metronomeUiTimers.delete(timerId);
          if (runId !== this.metronomeRunId || !this.metronome.running) return;
          this.metronome = { ...this.metronome, beat };
          this.emitMetronome();
        }, delay);
        this.metronomeUiTimers.add(timerId);
        this.metronomeNextTime += 60 / Math.max(1, this.metronome.bpm);
        this.metronomeNextBeat =
          (this.metronomeNextBeat + 1) % Math.max(2, this.metronome.beatsPerBar);
        guard += 1;
      }
    };

    tick();
    this.metronomeTimer = window.setInterval(tick, 25);
  }

  private scheduleMetronomeClick(time: number, accent: boolean): void {
    const context = this.context;
    const output = this.metronomeGain;
    if (!context || !output) return;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = accent ? 1400 : 950;
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.linearRampToValueAtTime(accent ? 0.55 : 0.32, time + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.start(time);
    oscillator.stop(time + 0.07);
    this.metronomeOscillators.add(oscillator);
    oscillator.onended = () => {
      this.metronomeOscillators.delete(oscillator);
      try {
        oscillator.disconnect();
        envelope.disconnect();
      } catch {
        // Nodos ya desconectados.
      }
    };
  }

  private stopMetronomeScheduler(): void {
    this.metronomeRunId += 1;
    if (this.metronomeTimer !== null) {
      window.clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
    }
    for (const timerId of this.metronomeUiTimers) {
      window.clearTimeout(timerId);
    }
    this.metronomeUiTimers.clear();
    for (const oscillator of this.metronomeOscillators) {
      try {
        oscillator.stop();
      } catch {
        // Ya detenido.
      }
      try {
        oscillator.disconnect();
      } catch {
        // Ya desconectado.
      }
    }
    this.metronomeOscillators.clear();
    this.metronomeNextBeat = 0;
  }

  private handleLooperCommand(payload: { action: LooperAction; level?: number }): void {
    if (payload.action === 'setLevel' || payload.level !== undefined) {
      const level = clampLooperLevel(payload.level ?? this.looperState.level);
      this.looperState = { ...this.looperState, level };
      if (this.looper) {
        this.looper.setLevel(level);
      } else {
        this.emitLooper();
      }
      if (payload.action === 'setLevel') return;
    }

    if (!this.context || !this.graph) {
      this.emitNotice('NO_SESSION', 'Autoriza la entrada antes de usar el looper.', 'warning');
      return;
    }
    if (!this.looper || !this.looperState.available) {
      this.emitNotice('LOOPER_UNAVAILABLE', 'El looper no está disponible en esta sesión.', 'warning');
      return;
    }
    const sent = this.looper.command(payload.action);
    if (!sent) {
      this.emitNotice('LOOPER_UNAVAILABLE', 'El looper no está disponible en esta sesión.', 'warning');
    }
  }

  private handleRecordingCommand(payload: {
    action: 'start' | 'stop' | 'download' | 'discard';
  }): void {
    switch (payload.action) {
      case 'start':
        this.startRecording();
        break;
      case 'stop':
        this.stopRecording(false);
        break;
      case 'download':
        this.downloadRecording();
        break;
      case 'discard':
        this.discardRecording();
        break;
    }
  }

  private startRecording(): void {
    if (!this.context || !this.graph) {
      this.emitNotice('NO_SESSION', 'Autoriza la entrada antes de grabar.', 'warning');
      return;
    }
    if (!this.recording.available || !recordingSupported()) {
      this.emitNotice(
        'RECORDING_UNAVAILABLE',
        'Este navegador no permite grabar audio local con MediaRecorder.',
        'warning',
      );
      return;
    }
    if (this.recording.recording) return;

    try {
      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ];
      const mimeType =
        candidates.find((candidate) => MediaRecorder.isTypeSupported?.(candidate)) ?? '';
      const recorder = mimeType
        ? new MediaRecorder(this.graph.recordingDestination.stream, { mimeType })
        : new MediaRecorder(this.graph.recordingDestination.stream);
      this.mediaRecorder = recorder;
      this.recordingChunks = [];
      this.recordingBlob = null;
      this.recordingDiscardOnStop = false;
      this.recordingStartedAt = performance.now();
      this.recording = {
        ...this.recording,
        available: true,
        recording: true,
        durationSec: 0,
        hasRecording: false,
        byteSize: 0,
        mimeType: recorder.mimeType || mimeType || null,
      };
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) this.recordingChunks.push(event.data);
      };
      recorder.onerror = () => {
        this.emitNotice(
          'RECORDING_FAILED',
          'La grabación se detuvo por un error del navegador.',
          'warning',
        );
        this.resetRecordingAfterError();
      };
      recorder.onstop = () => this.finalizeRecording();
      recorder.start(250);
      this.recordingTimer = window.setInterval(() => {
        if (!this.mediaRecorder || !this.recording.recording) return;
        const elapsed = Math.min(
          MAX_RECORDING_SECONDS,
          (performance.now() - this.recordingStartedAt) / 1000,
        );
        this.recording = { ...this.recording, durationSec: elapsed };
        this.emitRecording();
        if (elapsed >= MAX_RECORDING_SECONDS) {
          this.emitNotice(
            'RECORDING_MAX',
            'Se alcanzó el límite de 5 minutos; la grabación se detuvo.',
            'info',
          );
          this.stopRecording(false);
        }
      }, 200);
      this.emitRecording();
      this.emitNotice(
        'RECORDING_STARTED',
        'Grabación local iniciada. El audio no sale del navegador.',
        'info',
      );
    } catch (error) {
      this.emitNotice(
        'RECORDING_FAILED',
        `No se pudo iniciar la grabación: ${messageOf(error)}`,
        'warning',
      );
      this.mediaRecorder = null;
      this.recording = { ...this.recording, recording: false };
      this.emitRecording();
    }
  }

  private stopRecording(discard: boolean): void {
    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
    const recorder = this.mediaRecorder;
    if (!recorder || !this.recording.recording) {
      if (discard) this.discardRecording();
      return;
    }
    this.recordingDiscardOnStop = discard;
    this.recording = {
      ...this.recording,
      recording: false,
      durationSec: Math.min(
        MAX_RECORDING_SECONDS,
        (performance.now() - this.recordingStartedAt) / 1000,
      ),
    };
    this.emitRecording();
    try {
      recorder.stop();
    } catch {
      this.finalizeRecording();
    }
  }

  private finalizeRecording(): void {
    const discard = this.recordingDiscardOnStop;
    const mimeType = this.recording.mimeType ?? this.mediaRecorder?.mimeType ?? 'audio/webm';
    const chunks = this.recordingChunks;
    this.mediaRecorder = null;
    this.recordingChunks = [];
    this.recordingDiscardOnStop = false;
    if (discard || chunks.length === 0) {
      this.recordingBlob = null;
      this.recording = {
        ...this.recording,
        recording: false,
        durationSec: discard ? 0 : this.recording.durationSec,
        hasRecording: false,
        byteSize: 0,
        mimeType: null,
      };
    } else {
      const blob = new Blob(chunks, { type: mimeType });
      this.recordingBlob = blob;
      this.recording = {
        ...this.recording,
        recording: false,
        hasRecording: blob.size > 0,
        byteSize: blob.size,
        mimeType: blob.type || mimeType,
      };
    }
    this.emitRecording();
  }

  private resetRecordingAfterError(): void {
    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
    this.mediaRecorder = null;
    this.recordingChunks = [];
    this.recording = { ...this.recording, recording: false };
    this.emitRecording();
  }

  private discardRecording(): void {
    if (this.recording.recording) {
      this.stopRecording(true);
      return;
    }
    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
    this.mediaRecorder = null;
    this.recordingChunks = [];
    this.recordingBlob = null;
    this.recording = {
      ...this.recording,
      recording: false,
      durationSec: 0,
      hasRecording: false,
      byteSize: 0,
      mimeType: null,
    };
    this.emitRecording();
  }

  private abortRecording(): void {
    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
    const recorder = this.mediaRecorder;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // El grabador ya estaba inactivo.
      }
    }
    this.mediaRecorder = null;
    this.recordingChunks = [];
    this.recordingBlob = null;
    this.recording = { ...defaultRecordingState(), available: recordingSupported() };
    this.emitRecording();
  }

  private downloadRecording(): void {
    const blob = this.recordingBlob;
    if (!blob) {
      this.emitNotice(
        'RECORDING_EMPTY',
        'No hay ninguna grabación disponible para descargar.',
        'warning',
      );
      return;
    }
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const extension = blob.type.includes('ogg')
      ? 'ogg'
      : blob.type.includes('mp4')
        ? 'm4a'
        : 'webm';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `guitarverse-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    this.emitNotice('RECORDING_DOWNLOADED', 'Grabación descargada localmente.', 'info');
  }

  private async handleMidiCommand(payload: MidiCommandPayload): Promise<void> {
    switch (payload.action) {
      case 'enable':
        await this.enableMidi();
        break;
      case 'disable':
        this.disableMidi(true);
        break;
      case 'selectInput':
        this.selectMidiInput(payload.inputId);
        break;
      case 'learnStart':
        this.startMidiLearn(payload.target, payload.label);
        break;
      case 'learnCancel':
        this.cancelMidiLearn();
        break;
      case 'clearMappings':
        this.clearMidiMappings();
        break;
      case 'removeMapping':
        this.removeMidiMapping(payload.id);
        break;
    }
  }

  private async enableMidi(): Promise<void> {
    if (this.midiAccess && this.midi.enabled) {
      this.emitMidi();
      return;
    }
    if (!midiSupported()) {
      this.midi = { ...this.midi, supported: false };
      this.emitMidi();
      this.emitNotice(
        'MIDI_UNAVAILABLE',
        'Este navegador no expone Web MIDI. Usa Chrome o Edge de escritorio en HTTPS o localhost.',
        'warning',
      );
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      if (this.midiAccess) return;
      this.midiAccess = access;
      access.onstatechange = () => {
        if (this.midiAccess !== access) return;
        this.attachMidiInputs();
        this.emitMidi();
      };
      this.midi = {
        ...this.midi,
        supported: true,
        enabled: true,
        inputs: [],
        selectedInputId: null,
        learning: null,
        mappings: [...this.midiMappings],
      };
      this.attachMidiInputs();
      this.emitMidi();
      if (this.midi.inputs.length === 0) {
        this.emitNotice(
          'MIDI_NO_INPUTS',
          'MIDI activado, pero no se detectaron entradas. Conecta un controlador MIDI.',
          'warning',
        );
      } else {
        this.emitNotice(
          'MIDI_ENABLED',
          `MIDI activado (${this.midi.inputs.length} entrada(s)).`,
          'info',
        );
      }
    } catch (error) {
      this.midi = { ...this.midi, supported: true, enabled: false };
      this.emitMidi();
      this.emitNotice('MIDI_PERMISSION', `No se pudo activar MIDI: ${messageOf(error)}`, 'warning');
    }
  }

  private disableMidi(notify: boolean): void {
    const access = this.midiAccess;
    if (access) {
      access.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
      access.onstatechange = null;
    }
    this.midiAccess = null;
    this.midi = {
      ...this.midi,
      enabled: false,
      inputs: [],
      selectedInputId: null,
      learning: null,
      lastMessage: null,
      mappings: [...this.midiMappings],
    };
    this.emitMidi();
    if (notify) {
      this.emitNotice('MIDI_DISABLED', 'MIDI desactivado y entradas liberadas.', 'info');
    }
  }

  private attachMidiInputs(): void {
    const access = this.midiAccess;
    if (!access) return;
    const inputs: MidiInputOption[] = [];
    const selected = this.midi.selectedInputId;
    access.inputs.forEach((input) => {
      inputs.push({ id: input.id, name: input.name || `MIDI ${input.id}` });
      input.onmidimessage = null;
      if (selected && input.id !== selected) return;
      input.onmidimessage = (event) => this.handleMidiMessage(input.id, event);
    });
    const stillValid =
      selected && inputs.some((input) => input.id === selected) ? selected : null;
    this.midi = { ...this.midi, inputs, selectedInputId: stillValid };
  }

  private selectMidiInput(inputId: string | null): void {
    if (!this.midiAccess || !this.midi.enabled) {
      this.emitNotice('MIDI_REQUIRES_ENABLE', 'Activa MIDI antes de seleccionar una entrada.', 'warning');
      return;
    }
    const valid =
      inputId && this.midi.inputs.some((input) => input.id === inputId) ? inputId : null;
    this.midi = { ...this.midi, selectedInputId: valid };
    this.attachMidiInputs();
    this.emitMidi();
  }

  private startMidiLearn(target: MidiLearnTarget, label: string): void {
    if (!this.midiAccess || !this.midi.enabled) {
      this.emitNotice('MIDI_REQUIRES_ENABLE', 'Activa MIDI antes de aprender un control.', 'warning');
      return;
    }
    const safeLabel = label.trim().slice(0, 120) || 'Control MIDI';
    this.midi = { ...this.midi, learning: { target, label: safeLabel } };
    this.emitMidi();
    this.emitNotice(
      'MIDI_LEARN',
      `Mueve un control de tu dispositivo MIDI para asignarlo a ${safeLabel}.`,
      'info',
    );
  }

  private cancelMidiLearn(): void {
    if (!this.midi.learning) return;
    this.midi = { ...this.midi, learning: null };
    this.emitMidi();
  }

  private clearMidiMappings(): void {
    this.midiMappings = [];
    this.midi = { ...this.midi, mappings: [], learning: null };
    this.emitMidi();
  }

  private removeMidiMapping(id: string): void {
    this.midiMappings = this.midiMappings.filter((mapping) => mapping.id !== id);
    this.midi = { ...this.midi, mappings: [...this.midiMappings] };
    this.emitMidi();
  }

  private handleMidiMessage(inputId: string, event: MIDIMessageEvent): void {
    const data = event.data;
    if (!data || data.length < 3) return;
    const status = data[0] ?? 0;
    if ((status & 0xf0) !== 0xb0) return;
    const cc = data[1] ?? 0;
    const value = data[2] ?? 0;
    const channel = (status & 0x0f) + 1;
    const learning = this.midi.learning;
    if (learning) {
      const mapping: MidiMapping = {
        id: createMidiMappingId(),
        inputId,
        channel,
        cc,
        target: learning.target,
        label: learning.label,
      };
      this.midiMappings = [
        ...this.midiMappings.filter(
          (candidate) =>
            !(
              candidate.inputId === inputId &&
              candidate.channel === channel &&
              candidate.cc === cc
            ),
        ),
        mapping,
      ];
      this.midi = {
        ...this.midi,
        learning: null,
        mappings: [...this.midiMappings],
        lastMessage: `CC ${cc} · canal ${channel} · valor ${value}`,
      };
      this.applyMidiTarget(mapping.target, value);
      this.emitMidi();
      this.emitNotice('MIDI_LEARNED', `MIDI CC ${cc} asignado a ${learning.label}.`, 'info');
      return;
    }

    const matches = this.midiMappings.filter(
      (mapping) =>
        mapping.cc === cc &&
        mapping.channel === channel &&
        (!mapping.inputId || mapping.inputId === inputId),
    );
    if (matches.length === 0) return;
    for (const mapping of matches) this.applyMidiTarget(mapping.target, value);
    this.midi = {
      ...this.midi,
      lastMessage: `CC ${cc} · canal ${channel} · valor ${value} → ${matches
        .map((mapping) => mapping.label)
        .join(', ')}`,
    };
    this.emitMidi();
  }

  private applyMidiTarget(target: MidiLearnTarget, value: number): void {
    if (target.kind === 'master') {
      this.setMaster({ levelDb: midiCcToLinear(value, -60, 6) });
      return;
    }
    if (!this.moduleChain) return;
    const state = this.moduleChain.getStates().find((module) => module.id === target.moduleId);
    if (!state) return;
    const spec = PARAM_SPECS[state.type].find((candidate) => candidate.name === target.param);
    if (!spec || spec.type !== 'number') return;
    const min = spec.min ?? 0;
    const max = spec.max ?? 1;
    this.moduleChain.setParam(
      target.moduleId,
      target.param,
      midiCcToLinear(value, min, max),
    );
  }

  private async runLoopback(): Promise<void> {
    const context = this.context;
    const graph = this.graph;
    if (!context || !graph || this.session !== 'monitoring') {
      this.emitNotice(
        'LOOPBACK_REQUIRES_MONITORING',
        'Activa la monitorización y deja de tocar la guitarra antes de medir.',
        'warning',
      );
      return;
    }

    this.emitNotice(
      'LOOPBACK_START',
      'Prueba de loopback: no toques la guitarra durante la medición.',
      'info',
    );

    const oscillator = context.createOscillator();
    const beepGain = context.createGain();
    oscillator.frequency.value = 1000;
    beepGain.gain.value = 0;

    const startAt = context.currentTime + 0.05;
    beepGain.gain.setValueAtTime(0, startAt);
    beepGain.gain.linearRampToValueAtTime(0.2, startAt + 0.01);
    beepGain.gain.setValueAtTime(0.2, startAt + 0.12);
    beepGain.gain.linearRampToValueAtTime(0, startAt + 0.15);

    oscillator.connect(beepGain);
    beepGain.connect(graph.master);
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.17);

    const buffer = new Float32Array(graph.analyserInput.fftSize);
    const startedAt = performance.now();
    let done = false;

    const finish = (detected: boolean): void => {
      if (done) return;
      done = true;

      if (this.loopbackTimer !== null) {
        window.clearInterval(this.loopbackTimer);
        this.loopbackTimer = null;
      }
      if (this.loopbackTimeout !== null) {
        window.clearTimeout(this.loopbackTimeout);
        this.loopbackTimeout = null;
      }
      this.loopbackCleanup = null;

      try {
        oscillator.stop();
      } catch {
        // Ya detenido por la programación.
      }
      oscillator.disconnect();
      beepGain.disconnect();

      if (detected) {
        const result: LatencyResult = {
          ms: Math.max(0, Math.round(performance.now() - startedAt)),
          method: 'loopback',
          approximate: true,
        };
        this.emit({ type: 'latencyResult', payload: result });
        this.emitNotice(
          'LOOPBACK_RESULT',
          `Resultado aproximado: ${result.ms} ms. Depende del hardware y de la configuración.`,
          'info',
        );
      } else {
        this.emitNotice(
          'LOOPBACK_NOT_DETECTED',
          'No se detectó señal de retorno. Comprueba el loopback y el nivel de entrada.',
          'warning',
        );
      }
    };

    this.loopbackCleanup = () => finish(false);
    this.loopbackTimer = window.setInterval(() => {
      graph.analyserInput.getFloatTimeDomainData(buffer);
      if (peakOf(buffer) > 0.03) finish(true);
    }, 10);
    this.loopbackTimeout = window.setTimeout(() => finish(false), 2000);
  }
}
