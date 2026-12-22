import type { ModuleState, ModuleType, ParamSpec, ParamValue } from '../../types';
import { DEFAULT_IR_ID } from '../cabinets/irCatalog';
import { AMP_MODEL_IDS, CABINET_SIZES, DEFAULT_AMP_MODEL } from './ampModels';

const number = (
  name: string,
  min: number,
  max: number,
  fallback: number,
  unit?: string,
  smoothMs = 10,
  optional = false,
): ParamSpec => ({
  name,
  type: 'number',
  min,
  max,
  default: fallback,
  unit,
  smoothMs,
  ...(optional ? { optional: true } : {}),
});

// Cadena inicial práctica: un pedal, un amplificador y un gabinete.
// El resto de módulos siguen disponibles para añadir desde la pedalera.
// Evita apilar los 12 módulos a la vez, lo que atenuaba la señal procesada
// decenas de dB y hacía que solo se oyera la monitorización directa.
export const DEFAULT_CHAIN_ORDER: ModuleType[] = ['overdrive', 'amp-crunch', 'cabinet'];

export const IMPLEMENTED_TYPES: ModuleType[] = [
  'noise-gate',
  'compressor',
  'overdrive',
  'distortion',
  'eq',
  'amp-clean',
  'amp-crunch',
  'amp-high-gain',
  'cabinet',
  'chorus',
  'delay',
  'reverb',
];

export const PARAM_SPECS: Record<ModuleType, ParamSpec[]> = {
  'noise-gate': [
    number('threshold', -90, 0, -45, 'dB'),
    number('attack', 0.1, 100, 5, 'ms'),
    number('release', 1, 500, 120, 'ms'),
  ],
  compressor: [
    number('threshold', -60, 0, -24, 'dB'),
    number('ratio', 1, 20, 4, ':1'),
    number('attack', 1, 100, 10, 'ms'),
    number('release', 10, 1000, 120, 'ms'),
    number('makeupGain', -12, 18, 0, 'dB'),
  ],
  overdrive: [
    number('drive', 0, 1, 0.45, '%'),
    number('tone', 200, 12000, 3200, 'Hz'),
    number('level', -24, 6, -3, 'dB'),
  ],
  distortion: [
    number('gain', 0, 1, 0.7, '%'),
    number('tone', 200, 12000, 2600, 'Hz'),
    number('level', -24, 6, -3, 'dB'),
  ],
  'amp-clean': [
    number('gain', 0, 1, 0.25, '%'),
    number('volume', -24, 6, 0, 'dB', 15, true),
    number('bass', -12, 12, 0, 'dB'),
    number('middle', -12, 12, 0, 'dB'),
    number('treble', -12, 12, 0, 'dB'),
    number('presence', -12, 12, 0, 'dB', 15, true),
    number('resonance', -12, 12, 0, 'dB', 15, true),
    number('master', -24, 6, -4, 'dB'),
    number('reverb', 0, 1, 0, '%', 20, true),
    {
      name: 'model',
      type: 'enum',
      default: DEFAULT_AMP_MODEL['amp-clean'],
      options: [...AMP_MODEL_IDS],
      smoothMs: 10,
      optional: true,
    },
  ],
  'amp-crunch': [
    number('gain', 0, 1, 0.55, '%'),
    number('volume', -24, 6, 0, 'dB', 15, true),
    number('bass', -12, 12, 0, 'dB'),
    number('middle', -12, 12, -1, 'dB'),
    number('treble', -12, 12, 1, 'dB'),
    number('presence', -12, 12, 0, 'dB', 15, true),
    number('resonance', -12, 12, 0, 'dB', 15, true),
    number('master', -24, 6, -2, 'dB'),
    number('reverb', 0, 1, 0, '%', 20, true),
    {
      name: 'model',
      type: 'enum',
      default: DEFAULT_AMP_MODEL['amp-crunch'],
      options: [...AMP_MODEL_IDS],
      smoothMs: 10,
      optional: true,
    },
  ],
  'amp-high-gain': [
    number('gain', 0, 1, 0.8, '%'),
    number('volume', -24, 6, 0, 'dB', 15, true),
    number('bass', -12, 12, 2, 'dB'),
    number('middle', -12, 12, -2, 'dB'),
    number('treble', -12, 12, 2, 'dB'),
    number('presence', -12, 12, 0, 'dB', 15, true),
    number('resonance', -12, 12, 0, 'dB', 15, true),
    number('master', -24, 6, -6, 'dB'),
    number('reverb', 0, 1, 0, '%', 20, true),
    {
      name: 'model',
      type: 'enum',
      default: DEFAULT_AMP_MODEL['amp-high-gain'],
      options: [...AMP_MODEL_IDS],
      smoothMs: 10,
      optional: true,
    },
  ],
  cabinet: [
    {
      name: 'irId',
      type: 'enum',
      default: DEFAULT_IR_ID,
      options: [],
      smoothMs: 10,
    },
    number('level', -24, 6, 0, 'dB'),
    {
      name: 'size',
      type: 'enum',
      default: '4x12',
      options: [...CABINET_SIZES],
      smoothMs: 10,
      optional: true,
    },
  ],
  chorus: [
    number('rate', 0.05, 5, 0.6, 'Hz'),
    number('depth', 0, 1, 0.35, '%'),
    number('mix', 0, 1, 0.35, '%'),
  ],
  delay: [
    number('time', 20, 1500, 350, 'ms'),
    number('feedback', 0, 0.85, 0.35, '%'),
    number('mix', 0, 1, 0.25, '%'),
  ],
  reverb: [
    number('decay', 0, 1, 0.55, '%'),
    number('mix', 0, 1, 0.25, '%'),
  ],
  eq: [
    number('band1Frequency', 20, 20000, 100, 'Hz'),
    number('band1Gain', -18, 18, 0, 'dB'),
    number('band1Q', 0.1, 10, 1, 'Q'),
    number('band2Frequency', 20, 20000, 300, 'Hz'),
    number('band2Gain', -18, 18, 0, 'dB'),
    number('band2Q', 0.1, 10, 1, 'Q'),
    number('band3Frequency', 20, 20000, 1000, 'Hz'),
    number('band3Gain', -18, 18, 0, 'dB'),
    number('band3Q', 0.1, 10, 1, 'Q'),
    number('band4Frequency', 20, 20000, 3000, 'Hz'),
    number('band4Gain', -18, 18, 0, 'dB'),
    number('band4Q', 0.1, 10, 1, 'Q'),
    number('band5Frequency', 20, 20000, 8000, 'Hz'),
    number('band5Gain', -18, 18, 0, 'dB'),
    number('band5Q', 0.1, 10, 1, 'Q'),
  ],
};

export function defaultParamsFor(type: ModuleType): Record<string, ParamValue> {
  const params: Record<string, ParamValue> = {};
  for (const spec of PARAM_SPECS[type]) {
    params[spec.name] = spec.default;
  }
  return params;
}

export function createModuleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mod-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function buildDefaultChain(): ModuleState[] {
  return DEFAULT_CHAIN_ORDER.filter((type) => IMPLEMENTED_TYPES.includes(type)).map((type) => ({
    id: createModuleId(),
    type,
    enabled: true,
    params: defaultParamsFor(type),
  }));
}
