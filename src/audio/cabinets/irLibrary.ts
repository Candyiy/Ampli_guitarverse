import type { IRResource } from '../../types';
import { BUILTIN_IRS } from './irCatalog';
import { IrValidationError, MAX_IR_BYTES, validateWavBuffer } from './irLoader';

function newResourceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `user-${crypto.randomUUID()}`;
  }
  return `user-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export class IrLibrary {
  private readonly resources = new Map<string, IRResource>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly pending = new Map<string, Promise<AudioBuffer>>();

  constructor(private readonly context: AudioContext) {
    for (const resource of BUILTIN_IRS) {
      this.resources.set(resource.id, resource);
    }
  }

  list(): IRResource[] {
    return [...this.resources.values()].map((resource) => ({ ...resource }));
  }

  has(id: string): boolean {
    return this.resources.has(id);
  }

  async restore(resource: IRResource, blob: Blob): Promise<void> {
    if (this.resources.has(resource.id)) return;
    if (blob.size > MAX_IR_BYTES) {
      throw new IrValidationError('IR_TOO_LARGE', 'La IR supera el tamaño máximo de 10 MB.');
    }
    const arrayBuffer = await blob.arrayBuffer();
    const metadata = validateWavBuffer(arrayBuffer);
    let decoded: AudioBuffer;
    try {
      decoded = await this.context.decodeAudioData(arrayBuffer);
    } catch {
      throw new IrValidationError('IR_INVALID_WAV', 'No se pudo decodificar el WAV de la IR.');
    }
    this.resources.set(resource.id, {
      ...resource,
      format: metadata.format,
      channels: metadata.channels,
      durationSec: metadata.durationSec,
      bytes: metadata.bytes,
      builtin: false,
    });
    this.buffers.set(resource.id, decoded);
  }

  async loadBuffer(id: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(id);
    if (cached) return cached;

    const pending = this.pending.get(id);
    if (pending) return pending;

    const resource = this.resources.get(id);
    if (!resource) {
      throw new IrValidationError('IR_NOT_FOUND', `No se encontró la IR "${id}".`);
    }

    const loading = (async () => {
      const response = await fetch(resource.source);
      if (!response.ok) {
        throw new IrValidationError('IR_INVALID_WAV', 'No se pudo descargar la IR incluida.');
      }
      const arrayBuffer = await response.arrayBuffer();
      validateWavBuffer(arrayBuffer);
      let decoded: AudioBuffer;
      try {
        decoded = await this.context.decodeAudioData(arrayBuffer);
      } catch {
        throw new IrValidationError('IR_INVALID_WAV', 'No se pudo decodificar el WAV de la IR.');
      }
      this.buffers.set(id, decoded);
      return decoded;
    })();

    this.pending.set(id, loading);
    try {
      return await loading;
    } finally {
      this.pending.delete(id);
    }
  }

  async importIr(
    blob: Blob,
    name: string,
    license: string,
    source: string,
  ): Promise<IRResource> {
    if (blob.size > MAX_IR_BYTES) {
      throw new IrValidationError('IR_TOO_LARGE', 'La IR supera el tamaño máximo de 10 MB.');
    }
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) {
      throw new IrValidationError('IR_NAME_REQUIRED', 'El archivo necesita un nombre visible.');
    }

    const arrayBuffer = await blob.arrayBuffer();
    const metadata = validateWavBuffer(arrayBuffer);
    let decoded: AudioBuffer;
    try {
      decoded = await this.context.decodeAudioData(arrayBuffer);
    } catch {
      throw new IrValidationError('IR_INVALID_WAV', 'No se pudo decodificar el WAV de la IR.');
    }

    const resource: IRResource = {
      id: newResourceId(),
      name: cleanName,
      format: metadata.format,
      channels: metadata.channels,
      durationSec: metadata.durationSec,
      bytes: metadata.bytes,
      license: license.trim() || 'Responsabilidad del usuario',
      source: source.trim() || 'Archivo local del usuario',
      builtin: false,
    };

    this.resources.set(resource.id, resource);
    this.buffers.set(resource.id, decoded);
    return { ...resource };
  }
}
