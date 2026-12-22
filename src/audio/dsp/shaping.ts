import { finiteOr } from './numerics';

/** Curva de saturación determinista, reutilizable en tests y en WaveShaperNode. */
export function makeSaturationCurve(amount: number, samples = 2048): Float32Array<ArrayBuffer> {
  const safeSamples = Math.max(64, Math.floor(finiteOr(samples, 2048)));
  const k = Math.max(0, finiteOr(amount, 0)) * 100;
  const curve = new Float32Array(safeSamples);
  const degrees = Math.PI / 180;

  for (let index = 0; index < safeSamples; index += 1) {
    const x = (index * 2) / (safeSamples - 1) - 1;
    const y = ((3 + k) * x * 20 * degrees) / (Math.PI + k * Math.abs(x));
    curve[index] = Math.max(-1, Math.min(1, finiteOr(y, 0)));
  }

  return curve;
}
