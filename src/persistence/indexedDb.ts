import type { IRResource, Preset } from '../types';

export type StoredIrResource = IRResource & { blob: Blob };

const DB_NAME = 'guitarverse';
const DB_VERSION = 1;
const PRESETS_STORE = 'presets';
const RESOURCES_STORE = 'resources';

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('INDEXEDDB_UNAVAILABLE'));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PRESETS_STORE)) {
        db.createObjectStore(PRESETS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RESOURCES_STORE)) {
        db.createObjectStore(RESOURCES_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('INDEXEDDB_OPEN_FAILED'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('INDEXEDDB_REQUEST_FAILED'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('INDEXEDDB_TRANSACTION_FAILED'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('INDEXEDDB_TRANSACTION_ABORTED'));
  });
}

async function listStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  try {
    const transaction = db.transaction(storeName, 'readonly');
    const done = transactionDone(transaction);
    const result = await requestToPromise(
      transaction.objectStore(storeName).getAll() as IDBRequest<T[]>,
    );
    await done;
    return result;
  } finally {
    db.close();
  }
}

async function putRecord(storeName: string, value: unknown): Promise<void> {
  const db = await openDb();
  try {
    const transaction = db.transaction(storeName, 'readwrite');
    const done = transactionDone(transaction);
    await requestToPromise(transaction.objectStore(storeName).put(value));
    await done;
  } finally {
    db.close();
  }
}

async function deleteRecord(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  try {
    const transaction = db.transaction(storeName, 'readwrite');
    const done = transactionDone(transaction);
    await requestToPromise(transaction.objectStore(storeName).delete(key));
    await done;
  } finally {
    db.close();
  }
}

export function listPresets(): Promise<Preset[]> {
  return listStore<Preset>(PRESETS_STORE);
}

export function savePreset(preset: Preset): Promise<void> {
  return putRecord(PRESETS_STORE, preset);
}

export function deletePresetById(id: string): Promise<void> {
  return deleteRecord(PRESETS_STORE, id);
}

export function listStoredIrs(): Promise<StoredIrResource[]> {
  return listStore<StoredIrResource>(RESOURCES_STORE);
}

export function saveStoredIr(resource: StoredIrResource): Promise<void> {
  return putRecord(RESOURCES_STORE, resource);
}
