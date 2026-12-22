import { PresetValidationError } from './schema';

export const CURRENT_SCHEMA_VERSION = 1;

type RawPreset = Record<string, unknown>;
type Migration = (raw: RawPreset) => RawPreset;

/**
 * Migraciones explícitas entre versiones antiguas del esquema.
 * v1 es la primera versión publicada, así que todavía no hay entradas.
 * Cualquier versión futura o desconocida se rechaza sin tocar los presets guardados.
 */
const migrations = new Map<number, Migration>();

function isRecord(value: unknown): value is RawPreset {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function migratePresetObject(value: unknown): unknown {
  if (!isRecord(value)) return value;

  const rawVersion = value.schemaVersion;
  if (rawVersion === undefined) return value;

  if (
    typeof rawVersion !== 'number' ||
    !Number.isInteger(rawVersion) ||
    rawVersion < 1
  ) {
    throw new PresetValidationError(
      'UNSUPPORTED_SCHEMA',
      `schemaVersion "${String(rawVersion)}" no es compatible; se requiere la versión ${CURRENT_SCHEMA_VERSION}.`,
    );
  }

  if (rawVersion > CURRENT_SCHEMA_VERSION) {
    throw new PresetValidationError(
      'UNSUPPORTED_SCHEMA',
      `El preset usa schemaVersion ${rawVersion}, una versión futura. Actualiza la aplicación para importarlo.`,
    );
  }

  let current: RawPreset = value;
  let version = rawVersion;

  while (version < CURRENT_SCHEMA_VERSION) {
    const migration = migrations.get(version);
    if (!migration) {
      throw new PresetValidationError(
        'UNSUPPORTED_SCHEMA',
        `No existe una migración segura desde schemaVersion ${version}.`,
      );
    }
    current = migration(current);
    const nextVersion = current.schemaVersion;
    if (
      typeof nextVersion !== 'number' ||
      !Number.isInteger(nextVersion) ||
      nextVersion <= version
    ) {
      throw new PresetValidationError(
        'UNSUPPORTED_SCHEMA',
        `La migración desde schemaVersion ${version} produjo una versión inválida.`,
      );
    }
    version = nextVersion;
  }

  if (version !== CURRENT_SCHEMA_VERSION) {
    throw new PresetValidationError(
      'UNSUPPORTED_SCHEMA',
      `schemaVersion ${version} no es compatible; se requiere ${CURRENT_SCHEMA_VERSION}.`,
    );
  }

  return current;
}
