import { describe, expect, it } from 'vitest';
import type { EngineEvent } from '../../src/types';
import { CommandBus } from '../../src/audio/engine/CommandBus';
import { AudioEngine } from '../../src/audio/engine/AudioEngine';

function setupEngine() {
  const bus = new CommandBus();
  const events: EngineEvent[] = [];
  bus.on((event) => events.push(event));
  const engine = new AudioEngine(bus);
  expect(engine).toBeTruthy();
  return { bus, events };
}

function waitForQueue(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe('AudioEngine · herramientas de etapa 6 sin sesión', () => {
  it('acota el metrónomo y no lo inicia sin AudioContext', async () => {
    const { bus, events } = setupEngine();
    bus.send({ type: 'setMetronome', payload: { bpm: 900, beatsPerBar: 5, volume: 4 } });
    await waitForQueue();

    const state = events.find((event) => event.type === 'metronomeState');
    expect(state?.type).toBe('metronomeState');
    if (state?.type === 'metronomeState') {
      expect(state.payload.bpm).toBe(300);
      expect(state.payload.beatsPerBar).toBe(4);
      expect(state.payload.volume).toBe(1);
      expect(state.payload.running).toBe(false);
    }

    bus.send({ type: 'setMetronome', payload: { running: true } });
    await waitForQueue();
    const running = [...events]
      .reverse()
      .find((event) => event.type === 'metronomeState');
    expect(running?.type === 'metronomeState' && running.payload.running).toBe(false);
    expect(
      events.some((event) => event.type === 'notice' && event.payload.code === 'NO_SESSION'),
    ).toBe(true);
    expect(events.some((event) => event.type === 'sessionState')).toBe(false);
  });

  it('afinador, looper y grabación avisan sin sesión autorizada', async () => {
    const { bus, events } = setupEngine();
    bus.send({ type: 'setTuner', payload: { active: true, a4: 500 } });
    bus.send({ type: 'looper', payload: { action: 'record' } });
    bus.send({ type: 'recording', payload: { action: 'start' } });
    await waitForQueue();

    const tuner = events.find((event) => event.type === 'tunerState');
    expect(tuner?.type === 'tunerState' && tuner.payload.active).toBe(false);
    expect(tuner?.type === 'tunerState' && tuner.payload.a4).toBe(450);
    const noSession = events.filter(
      (event) => event.type === 'notice' && event.payload.code === 'NO_SESSION',
    );
    expect(noSession.length).toBeGreaterThanOrEqual(3);
    expect(events.some((event) => event.type === 'chainChanged')).toBe(false);
  });

  it('permite ajustar el nivel del looper y emitir su estado sin sesión', async () => {
    const { bus, events } = setupEngine();
    bus.send({ type: 'looper', payload: { action: 'setLevel', level: 3 } });
    await waitForQueue();
    const state = events.find((event) => event.type === 'looperState');
    expect(state?.type === 'looperState' && state.payload.level).toBe(1);
    expect(state?.type === 'looperState' && state.payload.available).toBe(false);
  });
});
