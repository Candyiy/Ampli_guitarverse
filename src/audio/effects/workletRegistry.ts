const loadedContexts = new WeakSet<AudioContext>();
const pendingContexts = new WeakMap<AudioContext, Promise<void>>();

// Cambiar la versión invalida cachés antiguas de los worklets (p. ej. la
// versión con `implements` en lugar de `extends AudioWorkletProcessor`).
const WORKLET_CACHE_VERSION = '6';

export async function ensureWorklets(context: AudioContext): Promise<void> {
  if (loadedContexts.has(context)) return;

  const pending = pendingContexts.get(context);
  if (pending) return pending;

  const version = `?v=${WORKLET_CACHE_VERSION}`;
  const loading = (async () => {
    await Promise.all([
      context.audioWorklet.addModule(`/worklets/gate-processor.js${version}`),
      context.audioWorklet.addModule(`/worklets/reverb-processor.js${version}`),
      context.audioWorklet.addModule(`/worklets/looper-processor.js${version}`),
    ]);
    loadedContexts.add(context);
  })();

  pendingContexts.set(context, loading);
  try {
    await loading;
  } finally {
    pendingContexts.delete(context);
  }
}
