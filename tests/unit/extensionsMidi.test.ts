import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineEvent } from '../../src/types';
import { CommandBus } from '../../src/audio/engine/CommandBus';
import { AudioEngine } from '../../src/audio/engine/AudioEngine';

interface FakeMidiInput {
  id: string;
  name: string;
  onmidimessage: ((event: { data: Uint8Array }) => void) | null;
}

function waitForQueue(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

function setupMidiEngine() {
  const input: FakeMidiInput = {
    id: 'in-1',
    name: 'Controlador de prueba',
    onmidimessage: null,
  };
  const access = {
    inputs: new Map([[input.id, input]]),
    onstatechange: null as (() => void) | null,
  };
  vi.stubGlobal('navigator', {
    requestMIDIAccess: vi.fn(async () => access),
  });
  const bus = new CommandBus();
  const events: EngineEvent[] = [];
  bus.on((event) => events.push(event));
  new AudioEngine(bus);
  return { bus, events, access, input };
}

describe('AudioEngine · MIDI local y aprendizaje CC', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('activa MIDI, detecta entradas y libera handlers al desactivar', async () => {
    const { bus, events, input } = setupMidiEngine();
    bus.send({ type: 'midi', payload: { action: 'enable' } });
    await waitForQueue();

    const enabled = [...events]
      .reverse()
      .find((event) => event.type === 'midiState');
    expect(enabled?.type === 'midiState' && enabled.payload.enabled).toBe(true);
    expect(enabled?.type === 'midiState' && enabled.payload.inputs.length).toBe(1);
    expect(enabled?.type === 'midiState' && enabled.payload.inputs[0]?.name).toBe(
      'Controlador de prueba',
    );
    expect(input.onmidimessage).toBeTypeOf('function');

    bus.send({ type: 'midi', payload: { action: 'disable' } });
    await waitForQueue();
    expect(input.onmidimessage).toBeNull();
    const disabled = [...events]
      .reverse()
      .find((event) => event.type === 'midiState');
    expect(disabled?.type === 'midiState' && disabled.payload.enabled).toBe(false);
  });

  it('aprende un CC, controla el nivel maestro y elimina la asignación', async () => {
    const { bus, events, input } = setupMidiEngine();
    bus.send({ type: 'midi', payload: { action: 'enable' } });
    await waitForQueue();

    bus.send({
      type: 'midi',
      payload: { action: 'learnStart', target: { kind: 'master' }, label: 'Nivel maestro' },
    });
    await waitForQueue();

    const handler = input.onmidimessage;
    expect(handler).toBeTypeOf('function');
    if (!handler) return;
    handler({ data: new Uint8Array([0xb0, 7, 127]) });

    const learned = [...events]
      .reverse()
      .find((event) => event.type === 'midiState');
    expect(learned?.type === 'midiState' && learned.payload.mappings.length).toBe(1);
    expect(learned?.type === 'midiState' && learned.payload.mappings[0]).toMatchObject({
      cc: 7,
      channel: 1,
      label: 'Nivel maestro',
      target: { kind: 'master' },
    });
    expect(learned?.type === 'midiState' && learned.payload.learning).toBeNull();

    const master = [...events]
      .reverse()
      .find((event) => event.type === 'masterState');
    expect(master?.type === 'masterState' && master.payload.levelDb).toBe(6);

    // Un CC no mapeado no altera el master.
    handler({ data: new Uint8Array([0xb0, 10, 0]) });
    expect(
      [...events].reverse().find((event) => event.type === 'masterState'),
    ).toMatchObject({ payload: { levelDb: 6 } });

    // El CC aprendido sigue controlando el master en mensajes posteriores.
    handler({ data: new Uint8Array([0xb0, 7, 0]) });
    const afterCc = [...events]
      .reverse()
      .find((event) => event.type === 'masterState');
    expect(afterCc?.type === 'masterState' && afterCc.payload.levelDb).toBe(-60);

    const mapping = [...events]
      .reverse()
      .find((event) => event.type === 'midiState');
    const mappingId =
      mapping?.type === 'midiState' ? mapping.payload.mappings[0]?.id : undefined;
    expect(mappingId).toBeTruthy();
    if (!mappingId) return;

    bus.send({
      type: 'midi',
      payload: { action: 'removeMapping', id: mappingId },
    });
    await waitForQueue();
    const removed = [...events]
      .reverse()
      .find((event) => event.type === 'midiState');
    expect(removed?.type === 'midiState' && removed.payload.mappings.length).toBe(0);

    // Sin asignación, el mismo CC ya no modifica el master.
    handler({ data: new Uint8Array([0xb0, 7, 127]) });
    const unchanged = [...events]
      .reverse()
      .find((event) => event.type === 'masterState');
    expect(unchanged?.type === 'masterState' && unchanged.payload.levelDb).toBe(-60);
  });

  it('avisa cuando Web MIDI no está disponible', async () => {
    vi.stubGlobal('navigator', {});
    const bus = new CommandBus();
    const events: EngineEvent[] = [];
    bus.on((event) => events.push(event));
    new AudioEngine(bus);

    bus.send({ type: 'midi', payload: { action: 'enable' } });
    await waitForQueue();
    const state = [...events].reverse().find((event) => event.type === 'midiState');
    expect(state?.type === 'midiState' && state.payload.supported).toBe(false);
    expect(
      events.some((event) => event.type === 'notice' && event.payload.code === 'MIDI_UNAVAILABLE'),
    ).toBe(true);
  });
});
