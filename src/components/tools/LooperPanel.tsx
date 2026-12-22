import { MAX_LOOP_SECONDS } from '../../audio/extensions/config';
import { useStudioStore } from '../../stores/studioStore';
import type { LooperMode } from '../../types';

const MODE_LABEL: Record<LooperMode, string> = {
  idle: 'En espera',
  recording: 'Grabando loop',
  playing: 'Reproduciendo',
  overdubbing: 'Sobregrabando',
};

export default function LooperPanel() {
  const session = useStudioStore((state) => state.session);
  const looper = useStudioStore((state) => state.looper);
  const looperAction = useStudioStore((state) => state.looperAction);

  const canUse = session === 'connected' || session === 'monitoring';
  const usable = canUse && looper.available;
  const hasLoop = looper.loopDurationSec > 0;
  const isRecording = looper.mode === 'recording';
  const isPlaying = looper.mode === 'playing';
  const isOverdubbing = looper.mode === 'overdubbing';
  const elapsed =
    looper.mode === 'recording'
      ? looper.progress * MAX_LOOP_SECONDS
      : looper.progress * looper.loopDurationSec;

  return (
    <section className="gv-panel p-5" aria-label="Looper">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="gv-title">Herramientas · Looper</p>
          <h2 className="mt-1 text-lg font-semibold">Bucle y overdub</h2>
        </div>
        <span
          role="status"
          aria-live="polite"
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            looper.mode === 'recording'
              ? 'bg-gv-red/20 text-gv-red'
              : isPlaying || isOverdubbing
                ? 'bg-gv-green/15 text-gv-green'
                : 'bg-gv-line text-gv-text'
          }`}
        >
          {looper.available ? MODE_LABEL[looper.mode] : 'No disponible'}
        </span>
      </div>

      <p className="mt-2 text-xs text-gv-muted">
        Graba la señal procesada después de la cadena. Duración máxima {MAX_LOOP_SECONDS} s.
        Requiere la sesión autorizada.
      </p>

      {canUse && !looper.available ? (
        <p className="mt-3 text-xs text-gv-amber">
          El worklet del looper no se pudo cargar en esta sesión.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-lg bg-gv-amber px-3 py-2 text-sm font-semibold text-gv-bg disabled:opacity-40"
          disabled={!usable || isRecording}
          onClick={() => looperAction('record')}
        >
          Grabar loop
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-3 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!usable || looper.mode === 'idle'}
          onClick={() => looperAction('stop')}
        >
          Detener
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-3 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!usable || !hasLoop || isRecording || isOverdubbing}
          onClick={() => looperAction('play')}
        >
          Reproducir
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40 ${
            isOverdubbing ? 'bg-gv-green/20 text-gv-green' : 'border border-gv-line'
          }`}
          disabled={!usable || !hasLoop || isRecording}
          aria-pressed={isOverdubbing}
          onClick={() => looperAction('overdub')}
        >
          {isOverdubbing ? 'Sobregrabando' : 'Sobregrabar'}
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-red/50 px-3 py-2 text-sm font-semibold text-gv-red disabled:opacity-40"
          disabled={looper.mode === 'idle' && !hasLoop}
          onClick={() => looperAction('clear')}
        >
          Borrar loop
        </button>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-gv-muted">
            {looper.mode === 'recording'
              ? `Grabando · ${elapsed.toFixed(1)} s`
              : hasLoop
                ? `Loop · ${looper.loopDurationSec.toFixed(2)} s`
                : 'Sin loop'}
          </span>
          <span className="tabular-nums text-gv-text">{Math.round(looper.progress * 100)} %</span>
        </div>
        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gv-line">
          <div
            className={`h-full rounded-full ${isRecording ? 'bg-gv-red' : 'bg-gv-green'}`}
            style={{ width: `${Math.max(0, Math.min(100, looper.progress * 100))}%` }}
          />
        </div>
      </div>

      <label className="mt-4 block text-sm">
        <span className="text-gv-muted">
          Nivel del loop · <span className="tabular-nums text-gv-text">{Math.round(looper.level * 100)} %</span>
        </span>
        <input
          type="range"
          aria-label="Nivel de reproducción del loop"
          className="mt-2 w-full accent-gv-amber"
          min={0}
          max={1}
          step={0.01}
          value={looper.level}
          onChange={(event) => looperAction('setLevel', Number(event.target.value))}
        />
      </label>
    </section>
  );
}
