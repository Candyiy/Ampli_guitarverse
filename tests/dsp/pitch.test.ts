import { describe, expect, it } from 'vitest';
import { detectPitch, frequencyToNote } from '../../src/audio/dsp/pitch';

function sine(frequency: number, sampleRate: number, length: number, amplitude = 0.5): Float32Array {
  const samples = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    samples[index] = amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  }
  return samples;
}

describe('detección de tono para afinador', () => {
  it('detecta A4 440 Hz con precisión razonable', () => {
    const detected = detectPitch(sine(440, 48000, 4096), 48000);
    expect(detected).not.toBeNull();
    if (!detected) return;
    expect(detected.frequency).toBeGreaterThan(437);
    expect(detected.frequency).toBeLessThan(443);
    expect(detected.confidence).toBeGreaterThan(0.8);
  });

  it('detecta E2 de guitarra (82.41 Hz) y asigna nota/octava', () => {
    const detected = detectPitch(sine(82.41, 48000, 4096), 48000);
    expect(detected).not.toBeNull();
    if (!detected) return;
    expect(detected.frequency).toBeGreaterThan(80);
    expect(detected.frequency).toBeLessThan(85);
    const note = frequencyToNote(detected.frequency, 440);
    expect(note?.note).toBe('E');
    expect(note?.octave).toBe(2);
    expect(Math.abs(note?.cents ?? 99)).toBeLessThan(8);
  });

  it('devuelve null con silencio o señal inválida', () => {
    expect(detectPitch(new Float32Array(4096), 48000)).toBeNull();
    expect(detectPitch(new Float32Array(4096), 0)).toBeNull();
    expect(detectPitch(new Float32Array(10), 48000)).toBeNull();
  });

  it('calcula notas con referencia A4 alternativa y rechaza frecuencias inválidas', () => {
    const a4 = frequencyToNote(440, 440);
    expect(a4).toEqual({ note: 'A', octave: 4, cents: 0, midi: 69 });
    const shifted = frequencyToNote(432, 432);
    expect(shifted?.note).toBe('A');
    expect(shifted?.octave).toBe(4);
    expect(shifted?.cents).toBeCloseTo(0, 5);
    expect(frequencyToNote(0)).toBeNull();
    expect(frequencyToNote(Number.NaN)).toBeNull();
  });
});
