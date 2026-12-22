/** Utilidades numéricas puras, compartidas por motor, worklets y pruebas. */

export function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
  const safeValue = finiteOr(value, min);
  return Math.min(max, Math.max(min, safeValue));
}

export function dbToGain(db: number): number {
  return Math.pow(10, finiteOr(db, -60) / 20);
}

export function gainToDb(gain: number): number {
  const safeGain = Math.max(1e-6, finiteOr(gain, 1e-6));
  return 20 * Math.log10(safeGain);
}
