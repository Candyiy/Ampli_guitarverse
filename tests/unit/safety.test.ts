import { describe, expect, it } from 'vitest';
import { clampMasterDb, sanitizeParam } from '../../src/audio/dsp/safety';
import type { ParamSpec } from '../../src/types';

const numberSpec: ParamSpec = {
  name: 'gain',
  type: 'number',
  min: 0,
  max: 10,
  default: 4,
  unit: 'dB',
};

describe('safety', () => {
  it('acota parámetros numéricos y sanea valores no finitos', () => {
    expect(sanitizeParam(7, numberSpec)).toBe(7);
    expect(sanitizeParam(99, numberSpec)).toBe(10);
    expect(sanitizeParam(-5, numberSpec)).toBe(0);
    expect(sanitizeParam(Number.NaN, numberSpec)).toBe(0);
  });

  it('respeta tipos boolean y enum con fallback seguro', () => {
    const boolSpec: ParamSpec = { name: 'enabled', type: 'boolean', default: true };
    const enumSpec: ParamSpec = {
      name: 'mode',
      type: 'enum',
      default: 'clean',
      options: ['clean', 'crunch'],
    };

    expect(sanitizeParam('no', boolSpec)).toBe(true);
    expect(sanitizeParam(false, boolSpec)).toBe(false);
    expect(sanitizeParam('unknown', enumSpec)).toBe('clean');
    expect(sanitizeParam('crunch', enumSpec)).toBe('crunch');
  });

  it('limita el volumen maestro a un rango seguro', () => {
    expect(clampMasterDb(0)).toBe(0);
    expect(clampMasterDb(40)).toBe(6);
    expect(clampMasterDb(-120)).toBe(-60);
    expect(clampMasterDb(Number.NaN)).toBe(-60);
  });
});
