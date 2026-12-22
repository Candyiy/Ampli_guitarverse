import { describe, expect, it } from 'vitest';
import {
  IrValidationError,
  MAX_IR_BYTES,
  validateWavBuffer,
} from '../../src/audio/cabinets/irLoader';

function makeWav(options: {
  channels?: number;
  bits?: number;
  sampleRate?: number;
  frames?: number;
  format?: number;
} = {}): ArrayBuffer {
  const channels = options.channels ?? 1;
  const bits = options.bits ?? 16;
  const sampleRate = options.sampleRate ?? 48000;
  const frames = options.frames ?? 480;
  const format = options.format ?? 1;
  const blockAlign = channels * (bits / 8);
  const dataBytes = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) bytes[offset + i] = value.charCodeAt(i);
  };

  text(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  text(36, 'data');
  view.setUint32(40, dataBytes, true);
  return buffer;
}

function expectIrError(buffer: ArrayBuffer, code: string): void {
  try {
    validateWavBuffer(buffer);
    throw new Error('Se esperaba un error de validación');
  } catch (error) {
    expect(error).toBeInstanceOf(IrValidationError);
    expect((error as IrValidationError).code).toBe(code);
  }
}

describe('irLoader', () => {
  it('acepta WAV PCM 16-bit mono y calcula duración', () => {
    const metadata = validateWavBuffer(makeWav({ frames: 4800 }));
    expect(metadata.format).toBe('pcm-16');
    expect(metadata.channels).toBe(1);
    expect(metadata.durationSec).toBeCloseTo(0.1, 6);
  });

  it('acepta WAV PCM 24-bit estéreo', () => {
    const metadata = validateWavBuffer(
      makeWav({ bits: 24, channels: 2, sampleRate: 44100, frames: 4410 }),
    );
    expect(metadata.format).toBe('pcm-24');
    expect(metadata.channels).toBe(2);
    expect(metadata.durationSec).toBeCloseTo(0.1, 6);
  });

  it('rechaza formatos que no sean PCM 16/24', () => {
    expectIrError(makeWav({ bits: 8 }), 'IR_UNSUPPORTED_FORMAT');
    expectIrError(makeWav({ format: 3 }), 'IR_UNSUPPORTED_FORMAT');
  });

  it('rechaza canales no permitidos', () => {
    expectIrError(makeWav({ channels: 3 }), 'IR_UNSUPPORTED_CHANNELS');
  });

  it('rechaza IRs de más de 5 segundos', () => {
    expectIrError(makeWav({ sampleRate: 8000, frames: 48001 }), 'IR_TOO_LONG');
  });

  it('rechaza archivos que no son WAV o están truncados', () => {
    expectIrError(new ArrayBuffer(16), 'IR_INVALID_WAV');
    const invalid = makeWav();
    new Uint8Array(invalid)[0] = 0;
    expectIrError(invalid, 'IR_INVALID_WAV');
  });

  it('rechaza archivos de más de 10 MB', () => {
    expectIrError(new ArrayBuffer(MAX_IR_BYTES + 1), 'IR_TOO_LARGE');
  });
});
