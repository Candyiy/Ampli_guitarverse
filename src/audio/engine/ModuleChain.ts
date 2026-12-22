import type { ModuleState, ModuleType, ParamValue } from '../../types';
import type { IrLibrary } from '../cabinets/irLibrary';
import { createModule } from '../effects/createModule';
import {
  buildDefaultChain,
  createModuleId,
  defaultParamsFor,
  IMPLEMENTED_TYPES,
} from '../effects/paramSpecs';
import type { DspModule } from '../effects/types';
import type { AudioGraph } from './GraphBuilder';

interface ChainRuntime {
  input: GainNode;
  tail: GainNode;
  modules: DspModule[];
}

interface ChainCallbacks {
  onChainChanged: (modules: ModuleState[]) => void;
  onModuleState: (moduleId: string, params: Record<string, ParamValue>, enabled: boolean) => void;
  onChainError: (error: unknown) => void;
}

const CROSSFADE_SECONDS = 0.01;

export class ModuleChain {
  private active: ChainRuntime;
  private pending: Promise<void> = Promise.resolve();
  private disposed = false;

  constructor(
    private readonly context: AudioContext,
    private readonly graph: AudioGraph,
    private readonly callbacks: ChainCallbacks,
    private readonly irLibrary: IrLibrary,
    initialStates?: ModuleState[],
  ) {
    const input = context.createGain();
    const tail = context.createGain();
    tail.gain.value = 1;
    graph.analyserInput.connect(input);
    input.connect(tail);
    tail.connect(graph.postChain);
    this.active = { input, tail, modules: [] };
    this.enqueue(initialStates ? initialStates : buildDefaultChain());
  }

  getStates(): ModuleState[] {
    return this.active.modules.map((module) => module.getState());
  }

  add(type: ModuleType, index?: number): Promise<void> {
    if (!IMPLEMENTED_TYPES.includes(type)) {
      return Promise.reject(new Error(`MODULE_NOT_AVAILABLE:${type}`));
    }
    const states = this.getStates();
    const state: ModuleState = {
      id: createModuleId(),
      type,
      enabled: true,
      params: defaultParamsFor(type),
    };
    const target = index === undefined ? states.length : Math.max(0, Math.min(states.length, index));
    states.splice(target, 0, state);
    return this.enqueue(states);
  }

  remove(moduleId: string): Promise<void> {
    return this.enqueue(this.getStates().filter((state) => state.id !== moduleId));
  }

  reorder(orderedIds: string[]): Promise<void> {
    const states = this.getStates();
    const byId = new Map(states.map((state) => [state.id, state]));
    const unique = new Set(orderedIds);

    if (orderedIds.length !== states.length || unique.size !== states.length) {
      return Promise.reject(new Error('INVALID_REORDER'));
    }
    const reordered = orderedIds.map((id) => byId.get(id));
    if (reordered.some((state) => state === undefined)) {
      return Promise.reject(new Error('INVALID_REORDER'));
    }
    return this.enqueue(reordered as ModuleState[]);
  }

  setParam(moduleId: string, name: string, value: ParamValue): void {
    const module = this.active.modules.find((candidate) => candidate.id === moduleId);
    if (!module) return;
    if (module.type === 'cabinet' && name === 'irId') {
      const irId = String(value).trim();
      if (!this.irLibrary.has(irId)) return;
      value = irId;
    }
    module.setParam(name, value);
    const state = module.getState();
    this.callbacks.onModuleState(moduleId, state.params, state.enabled);
  }

  setBypass(moduleId: string, enabled: boolean): void {
    const module = this.active.modules.find((candidate) => candidate.id === moduleId);
    if (!module) return;
    module.setBypass(enabled);
    const state = module.getState();
    this.callbacks.onModuleState(moduleId, state.params, state.enabled);
  }

  loadStates(states: ModuleState[]): Promise<void> {
    return this.enqueue(states);
  }

  dispose(): void {
    this.disposed = true;
    this.disposeRuntime(this.active);
  }

  private enqueue(states: ModuleState[]): Promise<void> {
    this.pending = this.pending
      .then(() => (this.disposed ? undefined : this.applySwap(states)))
      .catch((error: unknown) => {
        if (!this.disposed) this.callbacks.onChainError(error);
      });
    return this.pending;
  }

  private async buildRuntime(states: ModuleState[]): Promise<ChainRuntime> {
    const input = this.context.createGain();
    const tail = this.context.createGain();
    tail.gain.value = 0;

    const modules: DspModule[] = [];
    let previous: AudioNode = input;

    for (const state of states) {
      const module = await createModule(this.context, state, this.irLibrary);
      previous.connect(module.input);
      previous = module.output;
      modules.push(module);
    }

    previous.connect(tail);
    tail.connect(this.graph.postChain);
    return { input, tail, modules };
  }

  private async applySwap(states: ModuleState[]): Promise<void> {
    const next = await this.buildRuntime(states);
    if (this.disposed) {
      this.disposeRuntime(next);
      return;
    }

    const now = this.context.currentTime;
    next.tail.gain.setValueAtTime(0, now);
    next.tail.gain.linearRampToValueAtTime(1, now + CROSSFADE_SECONDS);

    const previous = this.active;
    previous.tail.gain.cancelScheduledValues(now);
    previous.tail.gain.setValueAtTime(previous.tail.gain.value, now);
    previous.tail.gain.linearRampToValueAtTime(0, now + CROSSFADE_SECONDS);

    this.graph.analyserInput.connect(next.input);
    this.active = next;

    window.setTimeout(() => this.disposeRuntime(previous), 40);
    this.callbacks.onChainChanged(this.getStates());
  }

  private disposeRuntime(runtime: ChainRuntime): void {
    try {
      this.graph.analyserInput.disconnect(runtime.input);
    } catch {
      // Ya desconectado.
    }
    try {
      runtime.tail.disconnect();
    } catch {
      // Ya desconectado.
    }
    for (const module of runtime.modules) {
      module.dispose();
    }
  }
}
