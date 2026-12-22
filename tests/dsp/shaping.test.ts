import { describe, expect, it } from 'vitest';
import { makeSaturationCurve } from '../../src/audio/dsp/shaping';

describe('shaping', () => {
  it('genera una curva determinista, finita y acotada', () => {
    const curve = makeSaturationCurve(0.5, 257);
    expect(curve).toHaveLength(257);
    const again = makeSaturationCurve(0.5, 257);
    expect(Array.from(curve)).toEqual(Array.from(again));

    for (const value of curve) {
      expect(Number.isFinite(value)).toBe(true);
      expect(Math.abs(value)).toBeLessThanOrEqual(1);
    }
    expect(curve[0]!).toBeLessThan(0);
    expect(curve[curve.length - 1]!).toBeGreaterThan(0);
    expect(curve[128]!).toBeCloseTo(0, 6);
  });

  it('sanea cantidad no finita o negativa sin producir NaN', () => {
    const curve = makeSaturationCurve(Number.NaN, 64);
    expect(curve).toHaveLength(64);
    for (const value of curve) expect(Number.isFinite(value)).toBe(true);
  });
});
