import { describe, expect, it } from 'vitest';
import type { Chain, MasterState, Preset } from '../../src/types';
import { defaultParamsFor } from '../../src/audio/effects/paramSpecs';
import {
  createPreset,
  parsePresetJson,
  serializePreset,
} from '../../src/presets/importExport';
import { migratePresetObject } from '../../src/presets/migrations';
import { PresetValidationError, validatePresetObject } from '../../src/presets/schema';

const PRESET_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MODULE_ID_1 = '11111111-1111-4111-8111-111111111111';
const MODULE_ID_2 = '22222222-2222-4222-8222-222222222222';
const MODULE_ID_3 = '33333333-3333-4333-8333-333333333333';

function fixtureChain(): Chain {
  const delayParams = defaultParamsFor('delay');
  delayParams.feedback = 0.85;
  return {
    modules: [
      {
        id: MODULE_ID_1,
        type: 'noise-gate',
        enabled: true,
        params: defaultParamsFor('noise-gate'),
      },
      {
        id: MODULE_ID_2,
        type: 'delay',
        enabled: false,
        params: delayParams,
      },
      {
        id: MODULE_ID_3,
        type: 'cabinet',
        enabled: true,
        params: defaultParamsFor('cabinet'),
      },
    ],
    selectedModuleId: MODULE_ID_2,
  };
}

function fixtureMaster(): MasterState {
  return { levelDb: -12, muted: true, limiterEnabled: true };
}

function fixturePreset(): Preset {
  return {
    schemaVersion: 1,
    id: PRESET_ID,
    name: 'Preset de prueba',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    master: fixtureMaster(),
    chain: fixtureChain(),
  };
}

function expectPresetError(run: () => unknown, code: string): void {
  try {
    run();
    throw new Error('Se esperaba un error de validación de preset');
  } catch (error) {
    expect(error).toBeInstanceOf(PresetValidationError);
    expect((error as PresetValidationError).code).toBe(code);
  }
}

describe('preset schema e import/export', () => {
  it('export → import → export preserva el JSON byte a byte', () => {
    const preset = fixturePreset();
    const first = serializePreset(preset);
    const parsed = parsePresetJson(first);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings).toEqual([]);
    expect(parsed.preset).toEqual(preset);
    expect(serializePreset(parsed.preset)).toBe(first);
  });

  it('createPreset genera UUID v4, clona la cadena y añade appMeta', () => {
    const chain = fixtureChain();
    const created = createPreset('  Mi sonido  ', chain, fixtureMaster());

    expect(created.schemaVersion).toBe(1);
    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(created.name).toBe('Mi sonido');
    expect(created.appMeta).toEqual({ version: '0.1.0' });
    expect(created.chain).toEqual(chain);
    expect(created.chain.modules[0]).not.toBe(chain.modules[0]);
    expect(created.chain.modules[0]!.params).not.toBe(chain.modules[0]!.params);
    expect(parsePresetJson(serializePreset(created)).ok).toBe(true);
  });

  it('ignora campos desconocidos con aviso en importación y los rechaza al guardar', () => {
    const raw = {
      ...fixturePreset(),
      extra: true,
      master: { ...fixtureMaster(), extraMaster: 1 },
      chain: {
        ...fixtureChain(),
        modules: [
          {
            ...fixtureChain().modules[0]!,
            params: { ...defaultParamsFor('noise-gate'), extraParam: 5 },
            extraModule: 'x',
          },
        ],
        selectedModuleId: MODULE_ID_1,
      },
    };

    const parsed = parsePresetJson(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(4);
    expect(parsed.preset.chain.modules).toHaveLength(1);
    expect('extra' in parsed.preset).toBe(false);

    expectPresetError(
      () => validatePresetObject({ ...fixturePreset(), extra: true }, { strict: true }),
      'INVALID_VALUE',
    );
    expectPresetError(
      () => serializePreset({ ...fixturePreset(), extra: true } as Preset),
      'INVALID_VALUE',
    );
  });

  it('rechaza JSON inválido con error claro', () => {
    const result = parsePresetJson('{ no-es-json');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_JSON');
  });

  it('rechaza versiones futuras o desconocidas y acepta v1', () => {
    const future = { ...fixturePreset(), schemaVersion: 2 };
    const futureResult = parsePresetJson(JSON.stringify(future));
    expect(futureResult.ok).toBe(false);
    if (!futureResult.ok) expect(futureResult.error.code).toBe('UNSUPPORTED_SCHEMA');

    const stringVersion = { ...fixturePreset(), schemaVersion: '1' };
    const stringResult = parsePresetJson(JSON.stringify(stringVersion));
    expect(stringResult.ok).toBe(false);
    if (!stringResult.ok) expect(stringResult.error.code).toBe('UNSUPPORTED_SCHEMA');

    expectPresetError(
      () => migratePresetObject({ schemaVersion: 99 }),
      'UNSUPPORTED_SCHEMA',
    );
    expectPresetError(
      () => migratePresetObject({ schemaVersion: 0 }),
      'UNSUPPORTED_SCHEMA',
    );
    expect(migratePresetObject(fixturePreset())).toEqual(fixturePreset());

    const missingResult = parsePresetJson(JSON.stringify({ ...fixturePreset(), schemaVersion: undefined }));
    expect(missingResult.ok).toBe(false);
    if (!missingResult.ok) expect(missingResult.error.code).toBe('MISSING_REQUIRED_FIELD');
  });

  it('rechaza tipos de módulo desconocidos', () => {
    const raw = fixturePreset();
    raw.chain.modules[0] = {
      ...raw.chain.modules[0]!,
      type: 'wah-desconocido' as never,
    };
    const result = parsePresetJson(JSON.stringify(raw));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_MODULE_TYPE');
  });

  it('rechaza parámetros fuera de rango, no finitos o ausentes', () => {
    const outOfRange = fixturePreset();
    outOfRange.chain.modules[1]!.params.feedback = 0.9;
    const rangeResult = parsePresetJson(JSON.stringify(outOfRange));
    expect(rangeResult.ok).toBe(false);
    if (!rangeResult.ok) expect(rangeResult.error.code).toBe('PARAM_OUT_OF_RANGE');

    const nonFinite = fixturePreset();
    nonFinite.chain.modules[1]!.params.time = Number.NaN;
    expectPresetError(() => validatePresetObject(nonFinite), 'PARAM_OUT_OF_RANGE');

    const missing = fixturePreset();
    delete missing.chain.modules[0]!.params.threshold;
    const missingResult = parsePresetJson(JSON.stringify(missing));
    expect(missingResult.ok).toBe(false);
    if (!missingResult.ok) expect(missingResult.error.code).toBe('MISSING_REQUIRED_FIELD');

    const masterRange = fixturePreset();
    masterRange.master.levelDb = 12;
    expectPresetError(() => validatePresetObject(masterRange), 'PARAM_OUT_OF_RANGE');
  });

  it('completa con defaults los parámetros opcionales ausentes en presets v1 antiguos', () => {
    const legacy = fixturePreset();
    legacy.chain.modules.push(
      {
        id: '44444444-4444-4444-8444-444444444444',
        type: 'amp-crunch',
        enabled: true,
        params: {
          gain: 0.55,
          bass: 0,
          middle: -1,
          treble: 1,
          master: -2,
        },
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        type: 'cabinet',
        enabled: true,
        params: { irId: defaultParamsFor('cabinet').irId, level: 0 },
      },
    );
    const { preset, warnings } = validatePresetObject(legacy, { strict: true });
    expect(warnings).toEqual([]);
    const amp = preset.chain.modules[3]!;
    expect(amp.params.model).toBe('british-rock');
    expect(amp.params.presence).toBe(0);
    expect(amp.params.reverb).toBe(0);
    expect(amp.params.volume).toBe(0);
    expect(amp.params.resonance).toBe(0);
    const cab = preset.chain.modules[4]!;
    expect(cab.params.size).toBe('4x12');
  });

  it('rechaza IDs duplicados, selección inexistente, fechas inválidas y cadenas enormes', () => {
    const duplicate = fixturePreset();
    duplicate.chain.modules[1]!.id = MODULE_ID_1;
    expectPresetError(() => validatePresetObject(duplicate), 'INVALID_VALUE');

    const badSelection = fixturePreset();
    badSelection.chain.selectedModuleId = '99999999-9999-4999-8999-999999999999';
    expectPresetError(() => validatePresetObject(badSelection), 'INVALID_VALUE');

    const badDate = fixturePreset();
    badDate.createdAt = '21/12/2026';
    expectPresetError(() => validatePresetObject(badDate), 'INVALID_VALUE');

    const reversedDate = fixturePreset();
    reversedDate.updatedAt = '2026-12-20T00:00:00.000Z';
    expectPresetError(() => validatePresetObject(reversedDate), 'INVALID_VALUE');

    const tooMany = fixturePreset();
    tooMany.chain.modules = Array.from({ length: 25 }, (_, index) => ({
      id: `${String(index).padStart(8, '0')}-1111-4111-8111-111111111111`,
      type: 'eq' as const,
      enabled: true,
      params: defaultParamsFor('eq'),
    }));
    expectPresetError(() => validatePresetObject(tooMany), 'TOO_MANY_MODULES');
  });

  it('rechaza nombre vacío o demasiado largo y recursos malformados', () => {
    const emptyName = fixturePreset();
    emptyName.name = '   ';
    expectPresetError(() => validatePresetObject(emptyName), 'MISSING_REQUIRED_FIELD');

    const longName = fixturePreset();
    longName.name = 'x'.repeat(61);
    expectPresetError(() => validatePresetObject(longName), 'INVALID_VALUE');

    const badResource = fixturePreset();
    badResource.chain.modules[2]!.resources = { irId: '   ' };
    expectPresetError(() => validatePresetObject(badResource), 'INVALID_VALUE');

    expectPresetError(
      () =>
        validatePresetObject(
          {
            ...fixturePreset(),
            chain: {
              ...fixtureChain(),
              modules: [
                {
                  ...fixtureChain().modules[2]!,
                  resources: { irId: 'builtin-small-room', extra: true },
                },
              ],
              selectedModuleId: MODULE_ID_3,
            },
          },
          { strict: true },
        ),
      'INVALID_VALUE',
    );
  });
});
