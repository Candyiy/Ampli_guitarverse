export interface PitchDetection {
  frequency: number;
  confidence: number;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface NoteReading {
  note: string;
  octave: number;
  cents: number;
  midi: number;
}

function rms(samples: Float32Array, stride: number): number {
  let sum = 0;
  let count = 0;
  for (let index = 0; index < samples.length; index += stride) {
    const value = samples[index] ?? 0;
    if (!Number.isFinite(value)) continue;
    sum += value * value;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/**
 * Detección de tono monofónica por autocorrelación con diezmado para señales
 * de guitarra (rango aproximado E2 82 Hz a E6 1319 Hz). No usa red ni nodos.
 */
export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
  options: { minHz?: number; maxHz?: number; rmsThreshold?: number } = {},
): PitchDetection | null {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || samples.length < 64) return null;

  const minHz = options.minHz ?? 70;
  const maxHz = options.maxHz ?? 1400;
  const rmsThreshold = options.rmsThreshold ?? 0.004;

  const stride = sampleRate >= 32000 ? 2 : 1;
  const effectiveRate = sampleRate / stride;
  const frameLength = Math.min(2048, Math.floor(samples.length / stride));
  if (frameLength < 64) return null;

  if (rms(samples, stride) < rmsThreshold) return null;

  const minLag = Math.max(2, Math.floor(effectiveRate / maxHz));
  const maxLag = Math.min(frameLength - 2, Math.ceil(effectiveRate / minHz));
  if (maxLag <= minLag) return null;

  const frame = new Float32Array(frameLength);
  for (let index = 0; index < frameLength; index += 1) {
    frame[index] = samples[index * stride] ?? 0;
  }

  const correlations = new Float32Array(maxLag + 1);
  let bestLag = -1;
  let bestScore = 0;

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let correlation = 0;
    let energyA = 0;
    let energyB = 0;
    const count = frameLength - lag;
    for (let index = 0; index < count; index += 1) {
      const a = frame[index] ?? 0;
      const b = frame[index + lag] ?? 0;
      correlation += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denominator = Math.sqrt(energyA * energyB);
    const score = denominator > 1e-9 ? correlation / denominator : 0;
    correlations[lag] = score;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestScore < 0.45) return null;

  // Buscar el primer pico local dominante para evitar octavas graves.
  for (let lag = minLag + 1; lag < bestLag; lag += 1) {
    const score = correlations[lag] ?? 0;
    if (score >= 0.9 * bestScore && score >= (correlations[lag - 1] ?? 0)) {
      let peakLag = lag;
      while (
        peakLag + 1 <= maxLag &&
        (correlations[peakLag + 1] ?? 0) > (correlations[peakLag] ?? 0)
      ) {
        peakLag += 1;
      }
      bestLag = peakLag;
      bestScore = correlations[peakLag] ?? score;
      break;
    }
  }

  // Refinado parabólico alrededor del pico.
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const left = correlations[bestLag - 1] ?? 0;
    const center = correlations[bestLag] ?? 0;
    const right = correlations[bestLag + 1] ?? 0;
    const denominator = 2 * (2 * center - left - right);
    if (Math.abs(denominator) > 1e-9) {
      const shift = (right - left) / denominator;
      if (shift > -0.5 && shift < 0.5) refinedLag = bestLag + shift;
    }
  }

  const frequency = effectiveRate / refinedLag;
  if (!Number.isFinite(frequency) || frequency < minHz || frequency > maxHz) return null;

  return {
    frequency,
    confidence: Math.max(0, Math.min(1, bestScore)),
  };
}

export function frequencyToNote(frequency: number, a4 = 440): NoteReading | null {
  if (!Number.isFinite(frequency) || frequency <= 0 || !Number.isFinite(a4) || a4 <= 0) {
    return null;
  }
  const midi = 69 + 12 * Math.log2(frequency / a4);
  if (!Number.isFinite(midi)) return null;
  const roundMidi = Math.round(midi);
  if (roundMidi < 0 || roundMidi > 127) return null;
  const index = ((roundMidi % 12) + 12) % 12;
  const note = NOTE_NAMES[index] ?? 'C';
  const octave = Math.floor(roundMidi / 12) - 1;
  const cents = Math.max(-50, Math.min(50, (midi - roundMidi) * 100));
  return { note, octave, cents, midi: roundMidi };
}
