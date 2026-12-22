import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMock = vi.hoisted(() => ({
  listPresets: vi.fn(),
  savePreset: vi.fn(),
  deletePresetById: vi.fn(),
  listStoredIrs: vi.fn(),
  saveStoredIr: vi.fn(),
}));

vi.mock('../../src/persistence/indexedDb', () => ({
  listPresets: dbMock.listPresets,
  savePreset: dbMock.savePreset,
  deletePresetById: dbMock.deletePresetById,
  listStoredIrs: dbMock.listStoredIrs,
  saveStoredIr: dbMock.saveStoredIr,
}));

import { useStudioStore } from '../../src/stores/studioStore';
import { BUILTIN_IRS } from '../../src/audio/cabinets/irCatalog';
import { defaultParamsFor } from '../../src/audio/effects/paramSpecs';
import type { Chain, Preset } from '../../src/types';

const PRESET_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MODULE_ID = '11111111-1111-4111-8111-111111111111';

function fixtureChain(): Chain {
  return {
    modules: [
      {
        id: MODULE_ID,
        type: 'noise-gate',
        enabled: false,
        params: { ...defaultParamsFor('noise-gate'), threshold: -40 },
      },
    ],
    selectedModuleId: MODULE_ID,
  };
}

function fixturePreset(id = PRESET_ID): Preset {
  return {
    schemaVersion: 1,
    id,
    name: 'Crunch local',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    master: { levelDb: -12, muted: true, limiterEnabled: true },
    chain: fixtureChain(),
  };
}

describe('studioStore · acciones de presets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.savePreset.mockResolvedValue(undefined);
    dbMock.deletePresetById.mockResolvedValue(undefined);
    dbMock.listPresets.mockResolvedValue([]);
    dbMock.listStoredIrs.mockResolvedValue([]);
    dbMock.saveStoredIr.mockResolvedValue(undefined);
    useStudioStore.setState({
      presets: [],
      selectedPresetId: null,
      error: null,
      notices: [],
      chain: { modules: [], selectedModuleId: null },
      master: { levelDb: -12, muted: true, limiterEnabled: true },
      irResources: BUILTIN_IRS.map((resource) => ({ ...resource })),
    });
  });

  it('importa un preset válido, lo persiste y avisa de campos ignorados', async () => {
    const raw = { ...fixturePreset(), campoExtra: 'ignorar' };
    const ok = await useStudioStore.getState().importPresetJson(JSON.stringify(raw));

    expect(ok).toBe(true);
    expect(dbMock.savePreset).toHaveBeenCalledTimes(1);
    const state = useStudioStore.getState();
    expect(state.presets).toHaveLength(1);
    expect(state.presets[0]?.name).toBe('Crunch local');
    expect(state.selectedPresetId).toBe(PRESET_ID);
    expect(state.error).toBeNull();
    expect(state.notices.map((notice) => notice.code)).toContain('PRESET_IMPORT_WARNINGS');
    expect(state.notices.map((notice) => notice.code)).toContain('PRESET_IMPORTED');
  });

  it('un JSON inválido no sobrescribe ni borra presets existentes', async () => {
    const existing = fixturePreset();
    useStudioStore.setState({ presets: [existing] });

    const ok = await useStudioStore.getState().importPresetJson('{ roto');
    expect(ok).toBe(false);
    expect(dbMock.savePreset).not.toHaveBeenCalled();
    const state = useStudioStore.getState();
    expect(state.presets).toEqual([existing]);
    expect(state.error?.code).toBe('INVALID_JSON');
  });

  it('un schemaVersion futuro se rechaza sin guardar y sin alterar la biblioteca', async () => {
    const existing = fixturePreset();
    useStudioStore.setState({ presets: [existing] });

    const future = JSON.stringify({ ...fixturePreset(), schemaVersion: 2 });
    const ok = await useStudioStore.getState().importPresetJson(future);
    expect(ok).toBe(false);
    expect(dbMock.savePreset).not.toHaveBeenCalled();
    expect(useStudioStore.getState().presets).toEqual([existing]);
    expect(useStudioStore.getState().error?.code).toBe('UNSUPPORTED_SCHEMA');
  });

  it('al importar un preset con id repetido genera un id nuevo', async () => {
    const existing = fixturePreset();
    useStudioStore.setState({ presets: [existing] });

    const ok = await useStudioStore
      .getState()
      .importPresetJson(JSON.stringify({ ...fixturePreset(), name: 'Crunch copia' }));
    expect(ok).toBe(true);
    const state = useStudioStore.getState();
    expect(state.presets).toHaveLength(2);
    expect(state.presets[0]?.name).toBe('Crunch copia');
    expect(state.presets[0]?.id).not.toBe(PRESET_ID);
  });

  it('guarda la cadena y el master actuales como preset nuevo', async () => {
    useStudioStore.setState({
      chain: fixtureChain(),
      master: { levelDb: -20, muted: true, limiterEnabled: false },
    });

    await useStudioStore.getState().saveCurrentPreset('Mi preset');

    expect(dbMock.savePreset).toHaveBeenCalledTimes(1);
    const saved = dbMock.savePreset.mock.calls[0]?.[0] as Preset;
    expect(saved.chain).toEqual(fixtureChain());
    expect(saved.master).toEqual({ levelDb: -20, muted: true, limiterEnabled: false });
    expect(useStudioStore.getState().presets[0]?.id).toBe(saved.id);
    expect(useStudioStore.getState().selectedPresetId).toBe(saved.id);
  });

  it('elimina un preset de IndexedDB y del estado', async () => {
    useStudioStore.setState({ presets: [fixturePreset()], selectedPresetId: PRESET_ID });
    await useStudioStore.getState().deletePreset(PRESET_ID);

    expect(dbMock.deletePresetById).toHaveBeenCalledWith(PRESET_ID);
    expect(useStudioStore.getState().presets).toEqual([]);
    expect(useStudioStore.getState().selectedPresetId).toBeNull();
  });
});
