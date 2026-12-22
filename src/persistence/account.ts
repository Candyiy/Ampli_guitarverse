import type { Preset } from '../types';
import { validatePresetObject } from '../presets/schema';
import * as local from './indexedDb';

export interface User { id: string; email: string; name: string }
export async function api<T = boolean>(action: string, params: object = {}): Promise<T> {
  const res = await fetch('/api/account', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-gv': '1' },
    body: JSON.stringify({ action, ...params }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data);
  return data;
}

let owner: string | null = null;
let version = 0;
export function switchLibrary(id: string | null) {
  owner = id;
  version++;
}

async function scoped<T>(operation: () => Promise<T>) {
  const start = version;
  const result = await operation();
  if (start !== version) throw new Error('La cuenta cambió durante la operación.');
  return result;
}

export function listPresets() {
  return scoped(async () => {
    if (!owner) return local.listPresets();
    const data = await api<Preset[]>('list', { owner });
    return data.map(row => validatePresetObject(row, { strict: true }).preset);
  });
}

export function savePreset(preset: Preset) {
  return scoped(async () => {
    if (!owner) return local.savePreset(preset);
    await api('save', { owner, preset });
  });
}

export function deletePresetById(id: string) {
  return scoped(async () => {
    if (!owner) return local.deletePresetById(id);
    await api('delete', { owner, id });
  });
}
