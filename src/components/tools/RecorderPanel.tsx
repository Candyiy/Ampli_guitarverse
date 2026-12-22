import { useStudioStore } from '../../stores/studioStore';

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes.toString().padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

export default function RecorderPanel() {
  const session = useStudioStore((state) => state.session);
  const recording = useStudioStore((state) => state.recording);
  const recordingAction = useStudioStore((state) => state.recordingAction);

  const canUse = session === 'connected' || session === 'monitoring';

  return (
    <section className="gv-panel p-5" aria-label="Grabadora local">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="gv-title">Herramientas · Grabación</p>
          <h2 className="mt-1 text-lg font-semibold">Grabadora local</h2>
        </div>
        <span
          role="status"
          aria-live="polite"
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            recording.recording
              ? 'bg-gv-red/20 text-gv-red'
              : recording.hasRecording
                ? 'bg-gv-green/15 text-gv-green'
                : 'bg-gv-line text-gv-text'
          }`}
        >
          {recording.recording
            ? 'Grabando'
            : recording.hasRecording
              ? 'Lista para descargar'
              : 'Sin grabación'}
        </span>
      </div>

      <p className="mt-2 text-xs text-gv-muted">
        Graba la salida procesada en memoria y descárgala como archivo local. Máximo{' '}
        {Math.round(recording.maxDurationSec / 60)} minutos; el audio no se sube a ningún servidor.
      </p>

      {!recording.available ? (
        <p className="mt-3 text-xs text-gv-amber">
          Este navegador no expone MediaRecorder o destinos de grabación compatibles.
        </p>
      ) : null}

      <div className="mt-4 rounded-lg border border-gv-line bg-gv-panel-2 p-4">
        <p className="text-2xl font-semibold tabular-nums text-gv-text">
          {formatDuration(recording.durationSec)}
        </p>
        <p className="mt-1 text-xs text-gv-muted">
          {recording.hasRecording
            ? `Archivo listo · ${(recording.byteSize / 1024).toFixed(1)} KB · ${recording.mimeType ?? 'audio'}`
            : recording.recording
              ? 'Capturando salida del estudio…'
              : 'Pulsa Grabar para capturar la salida procesada.'}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-lg bg-gv-amber px-3 py-2 text-sm font-semibold text-gv-bg disabled:opacity-40"
          disabled={!canUse || !recording.available || recording.recording}
          onClick={() => recordingAction('start')}
        >
          Grabar
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-3 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!recording.recording}
          onClick={() => recordingAction('stop')}
        >
          Detener
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-3 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={recording.recording || !recording.hasRecording}
          onClick={() => recordingAction('download')}
        >
          Descargar
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-red/50 px-3 py-2 text-sm font-semibold text-gv-red disabled:opacity-40"
          disabled={!recording.recording && !recording.hasRecording}
          onClick={() => recordingAction('discard')}
        >
          Descartar
        </button>
      </div>
    </section>
  );
}
