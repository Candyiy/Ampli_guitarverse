import { useStudioStore } from '../../stores/studioStore';

function centsLabel(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded === 0) return '0 cents';
  return `${rounded > 0 ? '+' : ''}${rounded} cents`;
}

export default function TunerPanel() {
  const session = useStudioStore((state) => state.session);
  const tuner = useStudioStore((state) => state.tuner);
  const setTuner = useStudioStore((state) => state.setTuner);

  const canUse = session === 'connected' || session === 'monitoring';
  const inTune = tuner.active && tuner.note !== '' && Math.abs(tuner.cents) <= 5;
  const markerLeft = `${Math.max(0, Math.min(100, 50 + (tuner.cents / 50) * 50))}%`;

  return (
    <section className="gv-panel p-5" aria-label="Afinador">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="gv-title">Herramientas · Afinador</p>
          <h2 className="mt-1 text-lg font-semibold">Afinador cromático</h2>
        </div>
        <button
          type="button"
          className="rounded-lg bg-gv-amber px-3 py-2 text-sm font-semibold text-gv-bg disabled:opacity-40"
          disabled={!canUse && !tuner.active}
          aria-pressed={tuner.active}
          onClick={() => setTuner({ active: !tuner.active })}
        >
          {tuner.active ? 'Detener afinador' : 'Activar afinador'}
        </button>
      </div>

      <p className="mt-2 text-xs text-gv-muted">
        Analiza la señal de entrada en local. Requiere la entrada autorizada.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-lg border border-gv-line bg-gv-panel-2 p-4 text-center">
          <p className="text-4xl font-semibold tabular-nums text-gv-text">
            {tuner.note ? `${tuner.note}${tuner.octave ?? ''}` : '—'}
          </p>
          <p
            className={`mt-1 text-sm font-semibold ${
              inTune ? 'text-gv-green' : tuner.note ? 'text-gv-amber' : 'text-gv-muted'
            }`}
            aria-live="polite"
          >
            {!tuner.active
              ? 'Afinador inactivo'
              : !tuner.note
                ? 'Toca una cuerda…'
                : inTune
                  ? 'Afinado'
                  : centsLabel(tuner.cents)}
          </p>
          <p className="mt-2 text-xs tabular-nums text-gv-muted">
            {tuner.active && tuner.frequency > 0
              ? `${tuner.frequency.toFixed(1)} Hz · ${centsLabel(tuner.cents)}`
              : 'Sin señal detectada'}
          </p>
        </div>

        <div>
          <label className="block text-sm">
            <span className="text-gv-muted">
              Referencia A4 · <span className="tabular-nums text-gv-text">{tuner.a4} Hz</span>
            </span>
            <input
              type="range"
              aria-label="Frecuencia de referencia A4 en hercios"
              className="mt-2 w-full accent-gv-amber"
              min={430}
              max={450}
              step={1}
              value={tuner.a4}
              onChange={(event) => setTuner({ a4: Number(event.target.value) })}
            />
          </label>

          <div className="mt-4">
            <div className="flex justify-between text-[10px] uppercase tracking-widest text-gv-muted">
              <span>-50</span>
              <span>0</span>
              <span>+50</span>
            </div>
            <div className="relative mt-1 h-2 rounded-full bg-gv-line">
              <div className="absolute left-1/2 top-[-3px] h-3.5 w-px bg-gv-muted" />
              {tuner.active && tuner.note ? (
                <div
                  className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                    inTune ? 'bg-gv-green' : 'bg-gv-amber'
                  }`}
                  style={{ left: markerLeft }}
                />
              ) : null}
            </div>
            <p className="mt-2 text-xs text-gv-muted">
              Confianza de detección:{' '}
              <span className="tabular-nums text-gv-text">
                {Math.round(tuner.confidence * 100)} %
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
