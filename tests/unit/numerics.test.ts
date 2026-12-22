import { describe, expect, it } from 'vitest';
import { clamp, dbToGain, finiteOr, gainToDb } from '../../src/audio/dsp/numerics';

describe('numerics', () => {
  it('sustituye valores no finitos por el fallback', () => {
    expect(finiteOr(12, 0)).toBe(12);
    expect(finiteOr(Number.NaN, 7)).toBe(7);
    expect(finiteOr(Number.POSITIVE_INFINITY, 7)).toBe(7);
  });

  it('acota valores al rango seguro', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(99, 0, 10)).toBe(10);
    expect(clamp(Number.NaN, -60, 6)).toBe(-60);
  });

  it('convierte dB a ganancia y viceversa', () => {
    expect(dbToGain(0)).toBeCloseTo(1, 6);
    expect(dbToGain(-60)).toBeCloseTo(0.001, 6);
    expect(gainToDb(dbToGain(-12))).toBeCloseTo(-12, 6);
  });
});
