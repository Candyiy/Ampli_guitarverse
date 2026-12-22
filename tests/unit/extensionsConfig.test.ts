import { describe, expect, it } from 'vitest';
import {
  clampA4,
  clampBpm,
  clampLooperLevel,
  clampUnit,
  defaultLooperState,
  defaultMetronomeState,
  defaultRecordingState,
  midiCcToLinear,
  normalizeBeatsPerBar,
} from '../../src/audio/extensions/config';
import { createMidiMappingId, midiTargetEquals } from '../../src/audio/midi/mappings';

describe('configuración de extensiones (etapa 6)', () => {
  it('acota tempo, compás, volumen, A4 y nivel del looper a valores seguros', () => {
    expect(clampBpm(10)).toBe(30);
    expect(clampBpm(999)).toBe(300);
    expect(clampBpm(Number.NaN)).toBe(100);
    expect(normalizeBeatsPerBar(2)).toBe(2);
    expect(normalizeBeatsPerBar(6)).toBe(6);
    expect(normalizeBeatsPerBar(5)).toBe(4);
    expect(normalizeBeatsPerBar(Number.NaN)).toBe(4);
    expect(clampUnit(2, 0.35)).toBe(1);
    expect(clampUnit(-1, 0.35)).toBe(0);
    expect(clampUnit(Number.NaN, 0.35)).toBe(0.35);
    expect(clampA4(300)).toBe(430);
    expect(clampA4(999)).toBe(450);
    expect(clampA4(Number.NaN)).toBe(440);
    expect(clampLooperLevel(5)).toBe(1);
    expect(clampLooperLevel(Number.NaN)).toBe(0.8);
  });

  it('valores por defecto son conservadores', () => {
    expect(defaultMetronomeState()).toMatchObject({
      running: false,
      bpm: 100,
      beatsPerBar: 4,
      volume: 0.35,
      beat: -1,
    });
    expect(defaultLooperState()).toMatchObject({
      available: false,
      mode: 'idle',
      loopDurationSec: 0,
      level: 0.8,
    });
    expect(defaultRecordingState(false)).toMatchObject({
      available: false,
      recording: false,
      durationSec: 0,
      maxDurationSec: 300,
    });
  });

  it('mapea CC MIDI 0..127 linealmente dentro del rango', () => {
    expect(midiCcToLinear(0, -60, 6)).toBe(-60);
    expect(midiCcToLinear(127, -60, 6)).toBe(6);
    expect(midiCcToLinear(64, 0, 1)).toBeCloseTo(64 / 127, 5);
    expect(midiCcToLinear(999, 0, 1)).toBe(1);
    expect(midiCcToLinear(-5, 0, 1)).toBe(0);
  });

  it('compara objetivos MIDI y genera identificadores', () => {
    expect(midiTargetEquals({ kind: 'master' }, { kind: 'master' })).toBe(true);
    expect(
      midiTargetEquals(
        { kind: 'module', moduleId: 'm1', param: 'drive' },
        { kind: 'module', moduleId: 'm1', param: 'drive' },
      ),
    ).toBe(true);
    expect(
      midiTargetEquals(
        { kind: 'module', moduleId: 'm1', param: 'drive' },
        { kind: 'module', moduleId: 'm1', param: 'tone' },
      ),
    ).toBe(false);
    expect(midiTargetEquals({ kind: 'master' }, { kind: 'module', moduleId: 'm1', param: 'drive' })).toBe(false);
    expect(createMidiMappingId()).toMatch(/^midi-/);
  });
});
