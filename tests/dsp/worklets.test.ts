import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

type ProcessorCtor = new () => WorkletProcessorLike;

const registry = new Map<string, ProcessorCtor>();

class FakeAudioWorkletProcessor {
  readonly port = {
    messages: [] as unknown[],
    onmessage: null as ((event: { data: unknown }) => void) | null,
    postMessage: (message: unknown) => {
      this.port.messages.push(message);
    },
  };
}

function param(value: number): Float32Array {
  return new Float32Array([value]);
}

function peak(buffer: Float32Array): number {
  let max = 0;
  for (const value of buffer) {
    if (Math.abs(value) > max) max = Math.abs(value);
  }
  return max;
}

function assertAllFinite(buffer: Float32Array): void {
  for (const value of buffer) expect(Number.isFinite(value)).toBe(true);
}

async function loadWorklets(): Promise<void> {
  await import('../../src/audio/worklets/gate-processor');
  await import('../../src/audio/worklets/reverb-processor');
  await import('../../src/audio/worklets/looper-processor');
}

describe('worklets DSP con arnés compartido', () => {
  beforeEach(async () => {
    registry.clear();
    vi.resetModules();
    vi.stubGlobal('sampleRate', 48000);
    vi.stubGlobal('AudioWorkletProcessor', FakeAudioWorkletProcessor);
    vi.stubGlobal('registerProcessor', (name: string, ctor: ProcessorCtor) => {
      registry.set(name, ctor);
    });
    await loadWorklets();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('registra procesadores que extienden AudioWorkletProcessor', () => {
    expect(registry.has('guitarverse-gate')).toBe(true);
    expect(registry.has('guitarverse-reverb')).toBe(true);
    expect(registry.has('guitarverse-looper')).toBe(true);
    for (const name of ['guitarverse-gate', 'guitarverse-reverb', 'guitarverse-looper']) {
      const ctor = registry.get(name);
      expect(ctor).toBeDefined();
      if (!ctor) continue;
      expect(ctor.prototype instanceof FakeAudioWorkletProcessor).toBe(true);
    }
  });

  it('noise gate deja pasar señal fuerte y silencia señal bajo el umbral', () => {
    const ctor = registry.get('guitarverse-gate');
    expect(ctor).toBeDefined();
    if (!ctor) return;

    const params = {
      threshold: param(-45),
      attack: param(1),
      release: param(50),
    };

    const loudOutput = [new Float32Array(128)];
    const loud = [new Float32Array(128).fill(0.5)];
    const loudGate = new ctor();
    loudGate.process([loud], [loudOutput], params);
    assertAllFinite(loudOutput[0]!);
    expect(peak(loudOutput[0]!)).toBeGreaterThan(0.2);

    const quietOutput = [new Float32Array(128)];
    const quiet = [new Float32Array(128).fill(0.00001)];
    const quietGate = new ctor();
    quietGate.process([quiet], [quietOutput], params);
    assertAllFinite(quietOutput[0]!);
    expect(peak(quietOutput[0]!)).toBeLessThan(0.001);

    const silentOutput = [new Float32Array(64)];
    const silentGate = new ctor();
    silentGate.process([[new Float32Array(64)]], [silentOutput], params);
    expect(peak(silentOutput[0]!)).toBe(0);
  });

  it('reverb con mix 0 devuelve la señal seca y con mix 0.5 genera cola finita', () => {
    const ctor = registry.get('guitarverse-reverb');
    expect(ctor).toBeDefined();
    if (!ctor) return;

    const dryReverb = new ctor();
    const dryOut = new Float32Array(64);
    const dryIn = new Float32Array(64);
    dryIn[0] = 1;
    dryReverb.process([[dryIn]], [[dryOut]], { decay: param(0.5), mix: param(0) });
    expect(dryOut[0]).toBeCloseTo(1, 6);
    expect(dryOut[63]).toBe(0);

    const wetReverb = new ctor();
    const params = { decay: param(0.8), mix: param(0.5) };
    let tailEnergy = 0;
    for (let block = 0; block < 12; block += 1) {
      const input = new Float32Array(512);
      if (block === 0) input[0] = 1;
      const output = new Float32Array(512);
      wetReverb.process([[input]], [[output]], params);
      assertAllFinite(output);
      if (block > 0) {
        for (const sample of output) tailEnergy += sample * sample;
      }
      if (block === 0) expect(output[0]).toBeCloseTo(0.25, 6);
    }
    expect(tailEnergy).toBeGreaterThan(0);
    expect(Number.isFinite(tailEnergy)).toBe(true);
  });

  it('looper graba, reproduce en bucle, sobregraba y se limpia', () => {
    const ctor = registry.get('guitarverse-looper');
    expect(ctor).toBeDefined();
    if (!ctor) return;

    const looper = new ctor() as unknown as {
      port: {
        messages: Array<{
          type?: string;
          mode?: string;
          progress?: number;
          loopDurationSec?: number;
        }>;
        onmessage: ((event: { data: unknown }) => void) | null;
      };
      process: (
        inputs: Float32Array[][],
        outputs: Float32Array[][],
        parameters: Record<string, Float32Array>,
      ) => boolean;
    };
    const params = { level: param(0.5) };
    const blockLength = 256;

    const send = (type: string) => looper.port.onmessage?.({ data: { type } });
    const runBlock = (inputValue: number | null) => {
      const input = inputValue === null ? [] : [new Float32Array(blockLength).fill(inputValue)];
      const left = new Float32Array(blockLength);
      const right = new Float32Array(blockLength);
      looper.process([input], [[left, right]], params);
      assertAllFinite(left);
      assertAllFinite(right);
      return { left, right };
    };

    // En espera: passthrough exacto de la señal viva.
    const idle = runBlock(0.25);
    expect(idle.left[0]).toBeCloseTo(0.25, 6);

    // Grabar 2 bloques (512 frames): la señal viva se monitoriza.
    send('record');
    const rec1 = runBlock(0.25);
    expect(rec1.left[0]).toBeCloseTo(0.25, 6);
    runBlock(0.5);
    send('stop');

    const stateMessage = [...looper.port.messages]
      .reverse()
      .find((message) => message.type === 'state');
    expect(stateMessage?.mode).toBe('playing');
    const expectedDuration = (blockLength * 2) / 48000;

    // Reproducir sin entrada: sale el loop atenuado por level 0.5.
    const play1 = runBlock(0);
    expect(play1.left[0]).toBeCloseTo(0.25 * 0.5, 5);
    expect(play1.left[blockLength - 1]).toBeCloseTo(0.25 * 0.5, 5);
    const play2 = runBlock(0);
    expect(play2.left[0]).toBeCloseTo(0.5 * 0.5, 5);
    // Al completar 512 frames vuelve al inicio del loop.
    const play3 = runBlock(0);
    expect(play3.left[0]).toBeCloseTo(0.25 * 0.5, 5);

    // Detener reproducción conserva el loop pero deja de reproducirlo.
    send('stop');
    const stopped = runBlock(0);
    expect(peak(stopped.left)).toBe(0);
    const stoppedState = [...looper.port.messages]
      .reverse()
      .find((message) => message.type === 'state');
    expect(stoppedState?.mode).toBe('idle');
    expect(stoppedState?.loopDurationSec).toBeCloseTo(expectedDuration, 6);
    const stoppedLive = runBlock(0.4);
    expect(stoppedLive.left[0]).toBeCloseTo(0.4, 6);

    // Overdub desde el inicio del loop: suma la señal viva al contenido existente.
    send('play');
    send('overdub');
    const over1 = runBlock(0.25);
    expect(over1.left[0]).toBeCloseTo(0.25 + 0.25 * 0.5, 5);
    send('stop');

    // La sobregrabación se escucha al reproducir de nuevo.
    send('play');
    const replay = runBlock(0);
    expect(replay.left[0]).toBeCloseTo(0.5 * 0.5, 5);

    send('clear');
    const cleared = runBlock(0);
    expect(peak(cleared.left)).toBe(0);
    const clearState = [...looper.port.messages]
      .reverse()
      .find((message) => message.type === 'state');
    expect(clearState?.mode).toBe('idle');
    expect(clearState?.loopDurationSec).toBe(0);
    expect(Number.isFinite(expectedDuration)).toBe(true);
  });
});
