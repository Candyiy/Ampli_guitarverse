import { describe, expect, it } from 'vitest';
import type { EngineEvent, Preset } from '../../src/types';
import { CommandBus } from '../../src/audio/engine/CommandBus';
import { AudioEngine } from '../../src/audio/engine/AudioEngine';
import { defaultParamsFor } from '../../src/audio/effects/paramSpecs';
import { DEFAULT_IR_ID } from '../../src/audio/cabinets/irCatalog';

const MODULE_ID = '11111111-1111-4111-8111-111111111111';
const PRESET_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function presetWithIr(irId: string): Preset {
  return {
    schemaVersion: 1,
    id: PRESET_ID,
    name: 'Preset con gabinete',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    master: { levelDb: -18, muted: false, limiterEnabled: true },
    chain: {
      modules: [
        {
          id: MODULE_ID,
          type: 'cabinet',
          enabled: true,
          params: { ...defaultParamsFor('cabinet'), irId },
        },
      ],
      selectedModuleId: MODULE_ID,
    },
  };
}

function setupEngine() {
  const bus = new CommandBus();
  const events: EngineEvent[] = [];
  bus.on((event) => events.push(event));
  const engine = new AudioEngine(bus);
  // Mantiene viva la referencia para que el bus no quede sin manejador.
  expect(engine).toBeTruthy();
  return { bus, events };
}

function waitForQueue(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('AudioEngine · loadPreset sin captura', () => {
  it('carga un preset válido en modo silenciado y sin emitir sessionState', async () => {
    const { bus, events } = setupEngine();
    bus.send({ type: 'loadPreset', payload: { preset: presetWithIr(DEFAULT_IR_ID) } });
    await waitForQueue();

    expect(events.some((event) => event.type === 'sessionState')).toBe(false);
    const master = events.find((event) => event.type === 'masterState');
    expect(master?.type === 'masterState' && master.payload.muted).toBe(true);
    expect(master?.type === 'masterState' && master.payload.levelDb).toBe(-18);

    const chain = events.find((event) => event.type === 'chainChanged');
    expect(chain?.type === 'chainChanged').toBe(true);
    if (chain?.type === 'chainChanged') {
      expect(chain.payload.modules[0]?.enabled).toBe(true);
      expect(chain.payload.modules[0]?.params.irId).toBe(DEFAULT_IR_ID);
    }
  });

  it('marca el gabinete en bypass y avisa si la IR referenciada no existe', async () => {
    const { bus, events } = setupEngine();
    bus.send({ type: 'loadPreset', payload: { preset: presetWithIr('user-inexistente') } });
    await waitForQueue();

    const chain = events.find((event) => event.type === 'chainChanged');
    expect(chain?.type === 'chainChanged').toBe(true);
    if (chain?.type === 'chainChanged') {
      expect(chain.payload.modules[0]?.enabled).toBe(false);
      expect(chain.payload.modules[0]?.params.irId).toBe(DEFAULT_IR_ID);
    }
    const missing = events.find(
      (event) => event.type === 'notice' && event.payload.code === 'MISSING_RESOURCE',
    );
    expect(missing?.type === 'notice' && missing.payload.severity).toBe('warning');
    expect(events.some((event) => event.type === 'sessionState')).toBe(false);
  });

  it('rechaza un preset con schemaVersion futura sin emitir cadena ni sesión', async () => {
    const { bus, events } = setupEngine();
    const future = { ...presetWithIr(DEFAULT_IR_ID), schemaVersion: 2 } as unknown as Preset;
    bus.send({ type: 'loadPreset', payload: { preset: future } });
    await waitForQueue();

    const error = events.find((event) => event.type === 'error');
    expect(error?.type === 'error' && error.payload.code).toBe('UNSUPPORTED_SCHEMA');
    expect(events.some((event) => event.type === 'chainChanged')).toBe(false);
    expect(events.some((event) => event.type === 'sessionState')).toBe(false);
  });
});
