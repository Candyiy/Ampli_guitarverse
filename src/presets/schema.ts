import type {
  Chain,
  MasterState,
  ModuleState,
  ModuleType,
  ParamSpec,
  ParamValue,
  Preset,
} from '../types';
import { PARAM_SPECS } from '../audio/effects/paramSpecs';

export type PresetErrorCode =
  | 'INVALID_JSON'
  | 'UNSUPPORTED_SCHEMA'
  | 'INVALID_MODULE_TYPE'
  | 'PARAM_OUT_OF_RANGE'
  | 'MISSING_REQUIRED_FIELD'
  | 'INVALID_VALUE'
  | 'TOO_MANY_MODULES';

export class PresetValidationError extends Error {
  constructor(
    readonly code: PresetErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PresetValidationError';
  }
}

const MODULE_TYPES = Object.keys(PARAM_SPECS) as ModuleType[];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRESET_KEYS = [
  'schemaVersion',
  'id',
  'name',
  'createdAt',
  'updatedAt',
  'master',
  'chain',
  'appMeta',
];
const MASTER_KEYS = ['levelDb', 'muted', 'limiterEnabled'];
const CHAIN_KEYS = ['modules', 'selectedModuleId'];
const MODULE_KEYS = ['id', 'type', 'enabled', 'params', 'resources'];
const RESOURCE_KEYS = ['irId'];
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(code: PresetErrorCode, message: string): never {
  throw new PresetValidationError(code, message);
}

function checkUnknownKeys(
  value: Record<string, unknown>,
  allowed: string[],
  strict: boolean,
  warnings: string[],
  context: string,
): void {
  for (const key of Object.keys(value)) {
    if (allowed.includes(key)) continue;
    const message = `${context}: campo desconocido "${key}"`;
    if (strict) fail('INVALID_VALUE', message);
    warnings.push(message);
  }
}

function readString(
  value: Record<string, unknown>,
  field: string,
  context: string,
): string {
  const raw = value[field];
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    fail('MISSING_REQUIRED_FIELD', `${context}.${field} es obligatorio.`);
  }
  return raw;
}

function validateMaster(value: unknown, strict: boolean, warnings: string[]): MasterState {
  if (!isRecord(value)) fail('INVALID_VALUE', 'master debe ser un objeto.');
  checkUnknownKeys(value, MASTER_KEYS, strict, warnings, 'master');

  const levelDb = value.levelDb;
  if (typeof levelDb !== 'number' || !Number.isFinite(levelDb)) {
    fail('PARAM_OUT_OF_RANGE', 'master.levelDb debe ser un número finito.');
  }
  if (levelDb < -60 || levelDb > 6) {
    fail('PARAM_OUT_OF_RANGE', 'master.levelDb debe estar entre -60 y +6 dB.');
  }
  if (typeof value.muted !== 'boolean' || typeof value.limiterEnabled !== 'boolean') {
    fail('INVALID_VALUE', 'master.muted y master.limiterEnabled deben ser booleanos.');
  }

  return {
    levelDb,
    muted: value.muted,
    limiterEnabled: value.limiterEnabled,
  };
}

function validateParamValue(
  value: unknown,
  spec: ParamSpec,
  context: string,
): ParamValue {
  if (spec.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      fail('PARAM_OUT_OF_RANGE', `${context} debe ser un número finito.`);
    }
    const min = spec.min ?? -Infinity;
    const max = spec.max ?? Infinity;
    if (value < min || value > max) {
      fail('PARAM_OUT_OF_RANGE', `${context} está fuera del rango ${min}..${max}.`);
    }
    return value;
  }

  if (spec.type === 'boolean') {
    if (typeof value !== 'boolean') fail('INVALID_VALUE', `${context} debe ser booleano.`);
    return value;
  }

  if (typeof value !== 'string') fail('INVALID_VALUE', `${context} debe ser texto.`);
  const options = spec.options ?? [];
  const text = value.trim();
  if (options.length > 0 ? !options.includes(text) : text.length === 0) {
    fail('INVALID_VALUE', `${context} no es una opción válida.`);
  }
  return text;
}

function validateModule(
  value: unknown,
  strict: boolean,
  warnings: string[],
  index: number,
  seenIds: Set<string>,
): ModuleState {
  const context = `chain.modules[${index}]`;
  if (!isRecord(value)) fail('INVALID_VALUE', `${context} debe ser un objeto.`);
  checkUnknownKeys(value, MODULE_KEYS, strict, warnings, context);

  const id = readString(value, 'id', context);
  if (!UUID_V4.test(id)) fail('INVALID_VALUE', `${context}.id debe ser UUID v4.`);
  if (seenIds.has(id)) fail('INVALID_VALUE', `${context}.id está duplicado.`);
  seenIds.add(id);

  const type = value.type;
  if (typeof type !== 'string' || !MODULE_TYPES.includes(type as ModuleType)) {
    fail('INVALID_MODULE_TYPE', `${context}.type no es un tipo de módulo reconocido.`);
  }
  if (typeof value.enabled !== 'boolean') {
    fail('INVALID_VALUE', `${context}.enabled debe ser booleano.`);
  }
  if (!isRecord(value.params)) fail('INVALID_VALUE', `${context}.params debe ser un objeto.`);

  const specs = PARAM_SPECS[type as ModuleType];
  const params: Record<string, ParamValue> = {};
  for (const spec of specs) {
    if (!(spec.name in value.params)) {
      if (spec.optional) {
        // Parámetros añadidos después de schemaVersion 1: los presets antiguos
        // siguen siendo válidos y se completan con su valor por defecto.
        params[spec.name] = spec.default;
        continue;
      }
      fail('MISSING_REQUIRED_FIELD', `${context}.params.${spec.name} es obligatorio.`);
    }
    params[spec.name] = validateParamValue(
      value.params[spec.name],
      spec,
      `${context}.params.${spec.name}`,
    );
  }

  for (const key of Object.keys(value.params)) {
    if (specs.some((spec) => spec.name === key)) continue;
    const message = `${context}.params: campo desconocido "${key}"`;
    if (strict) fail('INVALID_VALUE', message);
    warnings.push(message);
  }

  const moduleState: ModuleState = {
    id,
    type: type as ModuleType,
    enabled: value.enabled,
    params,
  };

  if (value.resources !== undefined) {
    if (!isRecord(value.resources)) fail('INVALID_VALUE', `${context}.resources debe ser un objeto.`);
    checkUnknownKeys(value.resources, RESOURCE_KEYS, strict, warnings, `${context}.resources`);
    if (value.resources.irId !== undefined) {
      if (typeof value.resources.irId !== 'string' || value.resources.irId.trim().length === 0) {
        fail('INVALID_VALUE', `${context}.resources.irId debe ser texto no vacío.`);
      }
      moduleState.resources = { irId: value.resources.irId.trim() };
    }
  }

  return moduleState;
}

function validateChain(value: unknown, strict: boolean, warnings: string[]): Chain {
  if (!isRecord(value)) fail('INVALID_VALUE', 'chain debe ser un objeto.');
  checkUnknownKeys(value, CHAIN_KEYS, strict, warnings, 'chain');
  if (!Array.isArray(value.modules)) fail('INVALID_VALUE', 'chain.modules debe ser un arreglo.');
  if (value.modules.length > 24) {
    fail('TOO_MANY_MODULES', 'La cadena no puede superar 24 módulos.');
  }

  const seenIds = new Set<string>();
  const modules = value.modules.map((module, index) =>
    validateModule(module, strict, warnings, index, seenIds),
  );

  let selectedModuleId: string | null = null;
  if (value.selectedModuleId !== undefined && value.selectedModuleId !== null) {
    if (typeof value.selectedModuleId !== 'string') {
      fail('INVALID_VALUE', 'chain.selectedModuleId debe ser texto o null.');
    }
    if (!seenIds.has(value.selectedModuleId)) {
      fail('INVALID_VALUE', 'chain.selectedModuleId debe referir a un módulo existente.');
    }
    selectedModuleId = value.selectedModuleId;
  }

  return { modules, selectedModuleId };
}

export function validatePresetObject(
  value: unknown,
  options: { strict?: boolean } = {},
): { preset: Preset; warnings: string[] } {
  const strict = options.strict ?? false;
  const warnings: string[] = [];

  if (!isRecord(value)) fail('INVALID_VALUE', 'El preset debe ser un objeto JSON.');
  if (value.schemaVersion === undefined) {
    fail('MISSING_REQUIRED_FIELD', 'schemaVersion es obligatorio.');
  }
  if (value.schemaVersion !== 1) {
    fail('UNSUPPORTED_SCHEMA', 'schemaVersion debe ser exactamente 1.');
  }
  checkUnknownKeys(value, PRESET_KEYS, strict, warnings, 'preset');

  const id = readString(value, 'id', 'preset');
  if (!UUID_V4.test(id)) fail('INVALID_VALUE', 'preset.id debe ser UUID v4.');

  const rawName = readString(value, 'name', 'preset').trim();
  if (rawName.length > 60) fail('INVALID_VALUE', 'preset.name no puede superar 60 caracteres.');

  const createdAt = readString(value, 'createdAt', 'preset');
  const updatedAt = readString(value, 'updatedAt', 'preset');
  if (!ISO_UTC.test(createdAt) || !ISO_UTC.test(updatedAt)) {
    fail('INVALID_VALUE', 'createdAt y updatedAt deben ser fechas ISO 8601 UTC (sufijo Z).');
  }
  const createdTime = Date.parse(createdAt);
  const updatedTime = Date.parse(updatedAt);
  if (!Number.isFinite(createdTime) || !Number.isFinite(updatedTime)) {
    fail('INVALID_VALUE', 'createdAt y updatedAt deben ser fechas ISO 8601 válidas.');
  }
  if (updatedTime < createdTime) {
    fail('INVALID_VALUE', 'updatedAt no puede ser anterior a createdAt.');
  }

  const master = validateMaster(value.master, strict, warnings);
  const chain = validateChain(value.chain, strict, warnings);

  let appMeta: Preset['appMeta'];
  if (value.appMeta !== undefined) {
    if (!isRecord(value.appMeta)) fail('INVALID_VALUE', 'appMeta debe ser un objeto.');
    checkUnknownKeys(value.appMeta, ['version'], strict, warnings, 'appMeta');
    if (value.appMeta.version !== undefined) {
      if (typeof value.appMeta.version !== 'string') {
        fail('INVALID_VALUE', 'appMeta.version debe ser texto.');
      }
      appMeta = { version: value.appMeta.version };
    }
  }

  const preset: Preset = {
    schemaVersion: 1,
    id,
    name: rawName,
    createdAt,
    updatedAt,
    master,
    chain,
  };
  if (appMeta) preset.appMeta = appMeta;

  return { preset, warnings };
}
