import type { MidiLearnTarget } from '../../types';

export function midiTargetEquals(a: MidiLearnTarget, b: MidiLearnTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'master' || b.kind === 'master') return true;
  return a.moduleId === b.moduleId && a.param === b.param;
}

export function createMidiMappingId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `midi-${crypto.randomUUID()}`;
  }
  return `midi-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
