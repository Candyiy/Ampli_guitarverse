import type { ModuleType } from '../../types';

export const MODULE_LABEL: Record<ModuleType, string> = {
  'noise-gate': 'Noise Gate',
  compressor: 'Compresor',
  overdrive: 'Overdrive',
  distortion: 'Distorsión',
  'amp-clean': 'Amplificador Clean',
  'amp-crunch': 'Amplificador Crunch',
  'amp-high-gain': 'Amplificador High Gain',
  cabinet: 'Gabinete IR',
  chorus: 'Chorus',
  delay: 'Delay',
  reverb: 'Reverb',
  eq: 'Ecualizador 5 bandas',
};

export function isAmpType(type: ModuleType): boolean {
  return type === 'amp-clean' || type === 'amp-crunch' || type === 'amp-high-gain';
}
