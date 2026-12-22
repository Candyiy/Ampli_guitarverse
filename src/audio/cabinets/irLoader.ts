export const MAX_IR_BYTES = 10 * 1024 * 1024;
export const MAX_IR_SECONDS = 5;

export type IrErrorCode =
  | 'IR_TOO_LARGE'
  | 'IR_INVALID_WAV'
  | 'IR_UNSUPPORTED_FORMAT'
  | 'IR_UNSUPPORTED_CHANNELS'
  | 'IR_TOO_LONG'
  | 'IR_EMPTY'
  | 'IR_NAME_REQUIRED'
  | 'IR_NOT_FOUND';

export class IrValidationError extends Error {
  constructor(
    readonly code: IrErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'IrValidationError';
  }
}

export interface WavMetadata {
  format: 'pcm-16' | 'pcm-24';
  channels: 1 | 2;
  sampleRate: number;
  durationSec: number;
  bytes: number;
  frames: number;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let result = '';
  for (let index = 0; index < length; index += 1) {
    result += String.fromCharCode(bytes[offset + index] ?? 0);
  }
  return result;
}

export function validateWavBuffer(buffer: ArrayBuffer): WavMetadata {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength > MAX_IR_BYTES) {
    throw new IrValidationError('IR_TOO_LARGE', 'La IR supera el tamaño máximo de 10 MB.');
  }
  if (bytes.byteLength < 44) {
    throw new IrValidationError('IR_INVALID_WAV', 'El archivo no es un WAV válido.');
  }
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') {
    throw new IrValidationError('IR_INVALID_WAV', 'El archivo no es un WAV RIFF/WAVE.');
  }

  const view = new DataView(buffer);
  let offset = 12;
  let audioFormat: number | null = null;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataSize: number | null = null;

  while (offset + 8 <= bytes.byteLength) {
    const id = ascii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (body + 4 > bytes.byteLength) break;

    if (id === 'fmt ') {
      if (size < 16 || body + 16 > bytes.byteLength) {
        throw new IrValidationError('IR_INVALID_WAV', 'Cabecera fmt incompleta.');
      }
      audioFormat = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bitsPerSample = view.getUint16(body + 14, true);
    } else if (id === 'data') {
      if (size === 0 || body + size > bytes.byteLength) {
        throw new IrValidationError('IR_INVALID_WAV', 'Bloque de audio incompleto o vacío.');
      }
      dataSize = size;
    }

    const next = body + size + (size % 2);
    if (next <= offset) break;
    offset = next;
  }

  if (audioFormat === null || dataSize === null) {
    throw new IrValidationError('IR_INVALID_WAV', 'Faltan bloques fmt o data en el WAV.');
  }
  if (audioFormat !== 1 || (bitsPerSample !== 16 && bitsPerSample !== 24)) {
    throw new IrValidationError(
      'IR_UNSUPPORTED_FORMAT',
      'Solo se admiten WAV PCM de 16 o 24 bits.',
    );
  }
  if (channels !== 1 && channels !== 2) {
    throw new IrValidationError(
      'IR_UNSUPPORTED_CHANNELS',
      'Solo se admiten IRs mono o estéreo.',
    );
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new IrValidationError('IR_INVALID_WAV', 'Frecuencia de muestreo inválida.');
  }

  const blockAlign = channels * (bitsPerSample / 8);
  const frames = Math.floor(dataSize / blockAlign);
  if (frames <= 0) {
    throw new IrValidationError('IR_EMPTY', 'La IR no contiene muestras de audio.');
  }
  const durationSec = frames / sampleRate;
  if (durationSec > MAX_IR_SECONDS) {
    throw new IrValidationError('IR_TOO_LONG', 'La IR supera la duración máxima de 5 segundos.');
  }

  return {
    format: bitsPerSample === 16 ? 'pcm-16' : 'pcm-24',
    channels: channels as 1 | 2,
    sampleRate,
    durationSec,
    bytes: bytes.byteLength,
    frames,
  };
}
