import type { ModuleType } from '../../types';

/**
 * Modelos originales de amplificador. Cada modelo define una personalidad sonora
 * (voicing sobre el motor de amplificador existente) y una identidad visual.
 * Los nombres y acabados son propios de GUITARVERSE; no representan marcas reales.
 */
export type AmpModelId =
  | 'british-rock'
  | 'american-clean'
  | 'vintage-blues'
  | 'modern-metal'
  | 'class-a-chime'
  | 'high-gain'
  | 'acoustic-amp';

export type CabinetSize = '1x8' | '1x10' | '1x12' | '2x12' | '4x12';

export interface AmpVoicing {
  gain: number;
  volume: number;
  bass: number;
  middle: number;
  treble: number;
  presence: number;
  resonance: number;
  master: number;
  reverb: number;
}

export interface AmpModelDefinition {
  id: AmpModelId;
  name: string;
  subtitle: string;
  /** Tipo de módulo DSP sobre el que se aplica el voicing. */
  baseType: Extract<ModuleType, 'amp-clean' | 'amp-crunch' | 'amp-high-gain'>;
  /** 'combo' integra el altavoz en el chasis; 'head' muestra cabezal + gabinete. */
  form: 'combo' | 'head';
  /** Gabinete recomendado para el modelo. */
  cabinet: CabinetSize;
  voicing: AmpVoicing;
}

export const AMP_MODEL_IDS: AmpModelId[] = [
  'british-rock',
  'american-clean',
  'vintage-blues',
  'modern-metal',
  'class-a-chime',
  'high-gain',
  'acoustic-amp',
];

export const AMP_MODELS: Record<AmpModelId, AmpModelDefinition> = {
  'british-rock': {
    id: 'british-rock',
    name: 'BRITISH ROCK',
    subtitle: 'Crunch clásico · cabezal + 4x12',
    baseType: 'amp-crunch',
    form: 'head',
    cabinet: '4x12',
    voicing: {
      gain: 0.6,
      volume: 0,
      bass: 2,
      middle: -1,
      treble: 2,
      presence: 1,
      resonance: 0,
      master: -5,
      reverb: 0.08,
    },
  },
  'american-clean': {
    id: 'american-clean',
    name: 'AMERICAN CLEAN',
    subtitle: 'Limpio cristalino · combo 2x12',
    baseType: 'amp-clean',
    form: 'combo',
    cabinet: '2x12',
    voicing: {
      gain: 0.22,
      volume: 0,
      bass: 1.5,
      middle: -1.5,
      treble: 2,
      presence: 0.5,
      resonance: 0,
      master: -3,
      reverb: 0.32,
    },
  },
  'vintage-blues': {
    id: 'vintage-blues',
    name: 'VINTAGE BLUES',
    subtitle: 'Tweed retro · combo 1x12',
    baseType: 'amp-crunch',
    form: 'combo',
    cabinet: '1x12',
    voicing: {
      gain: 0.42,
      volume: 0,
      bass: 1,
      middle: 0.5,
      treble: 0.5,
      presence: -0.5,
      resonance: 1,
      master: -4,
      reverb: 0.16,
    },
  },
  'modern-metal': {
    id: 'modern-metal',
    name: 'MODERN METAL',
    subtitle: 'Alta ganancia · cabezal + 4x12',
    baseType: 'amp-high-gain',
    form: 'head',
    cabinet: '4x12',
    voicing: {
      gain: 0.85,
      volume: 0,
      bass: 3,
      middle: -3,
      treble: 2.5,
      presence: 2.5,
      resonance: 2,
      master: -7,
      reverb: 0.05,
    },
  },
  'class-a-chime': {
    id: 'class-a-chime',
    name: 'CLASS A CHIME',
    subtitle: 'Campana británica · combo 1x12',
    baseType: 'amp-crunch',
    form: 'combo',
    cabinet: '1x12',
    voicing: {
      gain: 0.5,
      volume: 0,
      bass: -0.5,
      middle: 1.5,
      treble: 2.5,
      presence: 1.5,
      resonance: -1,
      master: -5,
      reverb: 0.12,
    },
  },
  'high-gain': {
    id: 'high-gain',
    name: 'HIGH GAIN',
    subtitle: 'Metal moderno · cabezal + 2x12',
    baseType: 'amp-high-gain',
    form: 'head',
    cabinet: '2x12',
    voicing: {
      gain: 0.78,
      volume: 0,
      bass: 1.5,
      middle: 0,
      treble: 1.5,
      presence: 1.5,
      resonance: 1,
      master: -6,
      reverb: 0.08,
    },
  },
  'acoustic-amp': {
    id: 'acoustic-amp',
    name: 'ACOUSTIC AMP',
    subtitle: 'Maderas nobles · combo 1x10',
    baseType: 'amp-clean',
    form: 'combo',
    cabinet: '1x10',
    voicing: {
      gain: 0.12,
      volume: 0,
      bass: 0.5,
      middle: 0.5,
      treble: 1.5,
      presence: 0,
      resonance: 0,
      master: -3,
      reverb: 0.28,
    },
  },
};

export const DEFAULT_AMP_MODEL: Record<
  Extract<ModuleType, 'amp-clean' | 'amp-crunch' | 'amp-high-gain'>,
  AmpModelId
> = {
  'amp-clean': 'american-clean',
  'amp-crunch': 'british-rock',
  'amp-high-gain': 'modern-metal',
};

export function isAmpModelId(value: unknown): value is AmpModelId {
  return typeof value === 'string' && (AMP_MODEL_IDS as string[]).includes(value);
}

export function resolveAmpModel(value: unknown, type: ModuleType): AmpModelDefinition {
  if (isAmpModelId(value)) return AMP_MODELS[value];
  if (type === 'amp-clean' || type === 'amp-crunch' || type === 'amp-high-gain') {
    return AMP_MODELS[DEFAULT_AMP_MODEL[type]];
  }
  return AMP_MODELS['american-clean'];
}

export const CABINET_SIZES: CabinetSize[] = ['1x8', '1x10', '1x12', '2x12', '4x12'];

export function isCabinetSize(value: unknown): value is CabinetSize {
  return typeof value === 'string' && (CABINET_SIZES as string[]).includes(value);
}

export const CABINET_SPEAKERS: Record<CabinetSize, number> = {
  '1x8': 1,
  '1x10': 1,
  '1x12': 1,
  '2x12': 2,
  '4x12': 4,
};

/**
 * Ajusta el voicing del modelo al tipo de módulo DSP real para que el resultado
 * sea coherente aunque el modelo se aplique sobre otro amplificador base.
 */
export function voicingForType(model: AmpModelDefinition, type: ModuleType): AmpVoicing {
  const v = model.voicing;
  const gainScale =
    type === 'amp-clean' ? 0.75 : type === 'amp-high-gain' ? 0.95 : 1;
  return {
    ...v,
    gain: Math.min(1, Math.max(0, v.gain * gainScale)),
  };
}
