import type { ParamSpec, ParamValue } from '../../types';
import { clamp, dbToGain, finiteOr } from './numerics';

export const SAFE_MASTER_DB = -12;
export const RAMP_SECONDS = 0.05;
export const MUTE_RAMP_SECONDS = 0;
export const MAX_DELAY_FEEDBACK = 0.85;

export function clampMasterDb(db: number): number {
  return clamp(db, -60, 6);
}

export function sanitizeParam(value: ParamValue, spec: ParamSpec): ParamValue {
  if (spec.type === 'boolean') {
    return typeof value === 'boolean' ? value : Boolean(spec.default);
  }

  if (spec.type === 'enum') {
    const options = spec.options ?? [];
    const candidate = String(value).trim();
    if (options.length === 0) {
      return candidate.length > 0 ? candidate : String(spec.default);
    }
    return options.includes(candidate) ? candidate : String(spec.default);
  }

  const numeric = typeof value === 'number' ? value : Number(value);
  if (spec.min !== undefined && spec.max !== undefined) {
    return clamp(numeric, spec.min, spec.max);
  }
  return finiteOr(numeric, Number(spec.default) || 0);
}

export function masterGain(levelDb: number): number {
  return dbToGain(clampMasterDb(levelDb));
}

export function peakToDb(peak: number): number {
  const safePeak = Math.max(1e-6, finiteOr(peak, 1e-6));
  return 20 * Math.log10(safePeak);
}
