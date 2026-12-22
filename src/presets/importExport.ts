import type { Chain, MasterState, Preset } from '../types';
import { migratePresetObject } from './migrations';
import {
  PresetValidationError,
  validatePresetObject,
  type PresetErrorCode,
} from './schema';

export type ParsePresetResult =
  | { ok: true; preset: Preset; warnings: string[] }
  | { ok: false; error: { code: PresetErrorCode; message: string } };

export function parsePresetJson(text: string): ParsePresetResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: { code: 'INVALID_JSON', message: 'El archivo no contiene JSON válido.' },
    };
  }

  try {
    const migrated = migratePresetObject(raw);
    const { preset, warnings } = validatePresetObject(migrated, { strict: false });
    return { ok: true, preset, warnings };
  } catch (error) {
    if (error instanceof PresetValidationError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    return {
      ok: false,
      error: { code: 'INVALID_VALUE', message: 'No se pudo validar el preset.' },
    };
  }
}

export function serializePreset(preset: Preset): string {
  const { preset: canonical } = validatePresetObject(preset, { strict: true });
  return `${JSON.stringify(canonical, null, 2)}\n`;
}

function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '00000000-0000-4000-8000-000000000000';
}

export function createPreset(name: string, chain: Chain, master: MasterState): Preset {
  const timestamp = new Date().toISOString();
  const candidate: Preset = {
    schemaVersion: 1,
    id: newUuid(),
    name,
    createdAt: timestamp,
    updatedAt: timestamp,
    master: { ...master },
    chain: {
      modules: chain.modules.map((module) => ({
        ...module,
        params: { ...module.params },
      })),
      selectedModuleId: chain.selectedModuleId,
    },
    appMeta: { version: '0.1.0' },
  };
  return validatePresetObject(candidate).preset;
}
