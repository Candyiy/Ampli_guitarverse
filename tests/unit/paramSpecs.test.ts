import { describe, expect, it } from 'vitest';
import {
  buildDefaultChain,
  DEFAULT_CHAIN_ORDER,
  defaultParamsFor,
  IMPLEMENTED_TYPES,
  PARAM_SPECS,
} from '../../src/audio/effects/paramSpecs';

describe('paramSpecs', () => {
  it('cada parámetro numérico tiene rango válido y default acotado', () => {
    for (const [type, specs] of Object.entries(PARAM_SPECS)) {
      for (const spec of specs) {
        if (spec.type !== 'number') {
          expect(typeof spec.default, `${type}.${spec.name}`).toBe('string');
          continue;
        }
        expect(spec.default, `${type}.${spec.name}`).toBeGreaterThanOrEqual(spec.min!);
        expect(spec.default, `${type}.${spec.name}`).toBeLessThanOrEqual(spec.max!);
        expect(spec.min!, `${type}.${spec.name}`).toBeLessThan(spec.max!);
      }
    }
  });

  it('los amplificadores exponen controles completos y el gabinete IR con tamaño', () => {
    for (const amp of ['amp-clean', 'amp-crunch', 'amp-high-gain'] as const) {
      expect(PARAM_SPECS[amp].map((spec) => spec.name)).toEqual([
        'gain',
        'volume',
        'bass',
        'middle',
        'treble',
        'presence',
        'resonance',
        'master',
        'reverb',
        'model',
      ]);
      const model = PARAM_SPECS[amp].find((spec) => spec.name === 'model');
      expect(model?.options).toContain('british-rock');
      expect(model?.options).toContain('acoustic-amp');
      for (const name of ['volume', 'presence', 'resonance', 'reverb', 'model']) {
        expect(PARAM_SPECS[amp].find((spec) => spec.name === name)?.optional).toBe(true);
      }
    }
    expect(PARAM_SPECS.cabinet.map((spec) => spec.name)).toEqual(['irId', 'level', 'size']);
    const size = PARAM_SPECS.cabinet.find((spec) => spec.name === 'size');
    expect(size?.options).toEqual(['1x8', '1x10', '1x12', '2x12', '4x12']);
  });

  it('chorus, delay y reverb exponen los parámetros mínimos con feedback acotado', () => {
    expect(PARAM_SPECS.chorus.map((spec) => spec.name)).toEqual(['rate', 'depth', 'mix']);
    expect(PARAM_SPECS.delay.map((spec) => spec.name)).toEqual(['time', 'feedback', 'mix']);
    expect(PARAM_SPECS.reverb.map((spec) => spec.name)).toEqual(['decay', 'mix']);
    const feedback = PARAM_SPECS.delay.find((spec) => spec.name === 'feedback');
    expect(feedback?.max).toBeLessThanOrEqual(0.85);
    expect(feedback?.default).toBeLessThanOrEqual(0.85);
  });

  it('el ecualizador expone 5 bandas con frecuencia, ganancia y Q', () => {
    const names = PARAM_SPECS.eq.map((spec) => spec.name);
    expect(names).toHaveLength(15);
    for (let band = 1; band <= 5; band += 1) {
      expect(names).toContain(`band${band}Frequency`);
      expect(names).toContain(`band${band}Gain`);
      expect(names).toContain(`band${band}Q`);
    }
  });

  it('la cadena por defecto es práctica y no apila todos los módulos', () => {
    const chain = buildDefaultChain();
    expect(chain.map((module) => module.type)).toEqual(DEFAULT_CHAIN_ORDER);
    expect(chain.map((module) => module.type)).toEqual(['overdrive', 'amp-crunch', 'cabinet']);
    expect(IMPLEMENTED_TYPES.filter((type) => !DEFAULT_CHAIN_ORDER.includes(type)).length).toBeGreaterThan(0);
    for (const module of chain) {
      expect(module.enabled).toBe(true);
      expect(module.params).toEqual(defaultParamsFor(module.type));
    }
  });
});
