import { describe, expect, it } from 'vitest';
import {
  AMP_MODELS,
  AMP_MODEL_IDS,
  CABINET_SIZES,
  DEFAULT_AMP_MODEL,
  isAmpModelId,
  isCabinetSize,
  resolveAmpModel,
  voicingForType,
} from '../../src/audio/effects/ampModels';
import { PARAM_SPECS } from '../../src/audio/effects/paramSpecs';

describe('ampModels', () => {
  it('define los siete modelos originales con su tipo DSP y formato válidos', () => {
    expect(AMP_MODEL_IDS).toHaveLength(7);
    for (const id of AMP_MODEL_IDS) {
      const model = AMP_MODELS[id];
      expect(model.id).toBe(id);
      expect(['amp-clean', 'amp-crunch', 'amp-high-gain']).toContain(model.baseType);
      expect(['combo', 'head']).toContain(model.form);
      expect(CABINET_SIZES).toContain(model.cabinet);
      expect(isAmpModelId(id)).toBe(true);
    }
  });

  it('los voicings caben en los rangos reales de PARAM_SPECS', () => {
    for (const id of AMP_MODEL_IDS) {
      const model = AMP_MODELS[id];
      const specs = PARAM_SPECS[model.baseType];
      for (const [name, value] of Object.entries(model.voicing)) {
        const spec = specs.find((candidate) => candidate.name === name);
        expect(spec, `${id}.${name}`).toBeDefined();
        expect(value, `${id}.${name}`).toBeGreaterThanOrEqual(spec!.min!);
        expect(value, `${id}.${name}`).toBeLessThanOrEqual(spec!.max!);
      }
      for (const name of ['volume', 'presence', 'resonance', 'reverb', 'model']) {
        expect(specs.some((spec) => spec.name === name)).toBe(true);
      }
    }
  });

  it('resuelve modelos desconocidos con el modelo por defecto del tipo de amplificador', () => {
    expect(resolveAmpModel('no-existe', 'amp-clean').id).toBe(DEFAULT_AMP_MODEL['amp-clean']);
    expect(resolveAmpModel(undefined, 'amp-crunch').id).toBe('british-rock');
    expect(resolveAmpModel('acoustic-amp', 'amp-high-gain').id).toBe('acoustic-amp');
  });

  it('escala la ganancia del voicing según el tipo DSP sin salir de 0..1', () => {
    const model = AMP_MODELS['modern-metal'];
    for (const type of ['amp-clean', 'amp-crunch', 'amp-high-gain'] as const) {
      const voicing = voicingForType(model, type);
      expect(voicing.gain).toBeGreaterThanOrEqual(0);
      expect(voicing.gain).toBeLessThanOrEqual(1);
    }
    expect(voicingForType(model, 'amp-clean').gain).toBeLessThan(model.voicing.gain);
  });

  it('valida los formatos de gabinete 1x8, 1x10, 1x12, 2x12 y 4x12', () => {
    for (const size of CABINET_SIZES) expect(isCabinetSize(size)).toBe(true);
    expect(isCabinetSize('8x10')).toBe(false);
    expect(isCabinetSize(undefined)).toBe(false);
  });
});
