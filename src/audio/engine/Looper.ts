import type { LooperMode, LooperState } from '../../types';
import { ensureWorklets } from '../effects/workletRegistry';
import { clampLooperLevel } from '../extensions/config';
import type { AudioGraph } from './GraphBuilder';

const CROSSFADE_SECONDS = 0.01;
const LOOPER_MODES: readonly LooperMode[] = ['idle', 'recording', 'playing', 'overdubbing'];

function parseMode(value: unknown): LooperMode | null {
  return typeof value === 'string' && (LOOPER_MODES as readonly string[]).includes(value)
    ? (value as LooperMode)
    : null;
}

export class Looper {
  private disposed = false;
  private state: LooperState;

  private constructor(
    private readonly context: AudioContext,
    private readonly graph: AudioGraph,
    private readonly node: AudioWorkletNode,
    private readonly wet: GainNode,
    initialLevel: number,
    private readonly onState: (state: LooperState) => void,
  ) {
    this.state = {
      available: true,
      mode: 'idle',
      loopDurationSec: 0,
      progress: 0,
      level: clampLooperLevel(initialLevel),
    };

    const levelParam = node.parameters.get('level');
    if (levelParam) levelParam.value = this.state.level;

    node.port.onmessage = (event) => this.handleMessage(event.data);
    node.connect(wet);
    wet.connect(graph.master);
    graph.postChain.connect(node);

    const now = context.currentTime;
    wet.gain.cancelScheduledValues(now);
    wet.gain.setValueAtTime(0, now);
    wet.gain.linearRampToValueAtTime(1, now + CROSSFADE_SECONDS);
    graph.postChainDirect.gain.cancelScheduledValues(now);
    graph.postChainDirect.gain.setValueAtTime(graph.postChainDirect.gain.value, now);
    graph.postChainDirect.gain.linearRampToValueAtTime(0, now + CROSSFADE_SECONDS);

    this.onState(this.getState());
  }

  static async create(
    context: AudioContext,
    graph: AudioGraph,
    initialLevel: number,
    onState: (state: LooperState) => void,
  ): Promise<Looper> {
    await ensureWorklets(context);
    const node = new AudioWorkletNode(context, 'guitarverse-looper', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    const wet = context.createGain();
    wet.gain.value = 0;
    return new Looper(context, graph, node, wet, initialLevel, onState);
  }

  getState(): LooperState {
    return { ...this.state };
  }

  setLevel(value: number): void {
    if (this.disposed) return;
    const level = clampLooperLevel(value);
    this.state = { ...this.state, level };
    const param = this.node.parameters.get('level');
    if (param) {
      const now = this.context.currentTime;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(level, now + CROSSFADE_SECONDS);
    }
    this.onState(this.getState());
  }

  command(action: 'record' | 'stop' | 'play' | 'overdub' | 'clear'): boolean {
    if (this.disposed) return false;
    this.node.port.postMessage({ type: action });
    return true;
  }

  private handleMessage(data: unknown): void {
    if (this.disposed || !data || typeof data !== 'object') return;
    const message = data as {
      type?: unknown;
      mode?: unknown;
      loopDurationSec?: unknown;
      progress?: unknown;
    };

    if (message.type === 'state') {
      const mode = parseMode(message.mode) ?? this.state.mode;
      const rawDuration = Number(message.loopDurationSec);
      const loopDurationSec = Number.isFinite(rawDuration)
        ? Math.max(0, rawDuration)
        : this.state.loopDurationSec;
      const progress =
        mode === 'recording' || mode === 'idle' ? 0 : this.state.progress;
      this.state = { ...this.state, mode, loopDurationSec, progress };
      this.onState(this.getState());
      return;
    }

    if (message.type === 'progress') {
      const rawProgress = Number(message.progress);
      if (!Number.isFinite(rawProgress)) return;
      this.state = {
        ...this.state,
        progress: Math.max(0, Math.min(1, rawProgress)),
      };
      this.onState(this.getState());
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.node.port.onmessage = null;
    try {
      this.graph.postChain.disconnect(this.node);
    } catch {
      // Ya desconectado.
    }
    try {
      this.node.disconnect();
    } catch {
      // Ya desconectado.
    }
    try {
      this.wet.disconnect();
    } catch {
      // Ya desconectado.
    }
    try {
      const now = this.context.currentTime;
      this.graph.postChainDirect.gain.cancelScheduledValues(now);
      this.graph.postChainDirect.gain.setValueAtTime(this.graph.postChainDirect.gain.value, now);
      this.graph.postChainDirect.gain.linearRampToValueAtTime(1, now + CROSSFADE_SECONDS);
    } catch {
      // El contexto puede estar cerrándose.
    }
  }
}
