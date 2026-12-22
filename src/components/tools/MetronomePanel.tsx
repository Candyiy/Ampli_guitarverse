import { ALLOWED_BEATS_PER_BAR, MAX_BPM, MIN_BPM } from '../../audio/extensions/config';
import { useStudioStore } from '../../stores/studioStore';

export default function MetronomePanel() {
  const session = useStudioStore((state) => state.session);
  const metronome = useStudioStore((state) => state.metronome);
  const setMetronome = useStudioStore((state) => state.setMetronome);

  const canUse = session === 'connected' || session === 'monitoring';
  const beats = Array.from({ length: metronome.beatsPerBar }, (_, index) => index);

  return (
    <section className="gv-panel p-5" aria-label="Metrónomo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="gv-title">Herramientas · Metrónomo</p>
          <h2 className="mt-1 text-lg font-semibold">Pulso de práctica</h2>
        </div>
        <button
          type="button"
          className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40 ${
            metronome.running
              ? 'border border-gv-line text-gv-text'
              : 'bg-gv-amber text-gv-bg'
          }`}
          disabled={!canUse && !metronome.running}
          aria-pressed={metronome.running}
          onClick={() => setMetronome({ running: !metronome.running })}
        >
          {metronome.running ? 'Detener metrónomo' : 'Iniciar metrónomo'}
        </button>
      </div>

      <p className="mt-2 text-xs text-gv-muted">
        Clic sincronizado con el reloj de audio. Pasa por el master, así que el mute maestro también lo silencia.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-gv-muted">
            Tempo · <span className="tabular-nums text-gv-text">{metronome.bpm} BPM</span>
          </span>
          <input
            type="range"
            aria-label="Tempo en pulsos por minuto"
            className="mt-2 w-full accent-gv-amber"
            min={MIN_BPM}
            max={MAX_BPM}
            step={1}
            value={metronome.bpm}
            onChange={(event) => setMetronome({ bpm: Number(event.target.value) })}
          />
        </label>

        <label className="block text-sm">
          <span className="text-gv-muted">Pulsos por compás</span>
          <select
            className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-gv-text"
            value={metronome.beatsPerBar}
            onChange={(event) => setMetronome({ beatsPerBar: Number(event.target.value) })}
          >
            {ALLOWED_BEATS_PER_BAR.map((value) => (
              <option key={value} value={value}>
                {value} pulsos
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm sm:col-span-2">
          <span className="text-gv-muted">
            Volumen del clic ·{' '}
            <span className="tabular-nums text-gv-text">
              {Math.round(metronome.volume * 100)} %
            </span>
          </span>
          <input
            type="range"
            aria-label="Volumen del metrónomo"
            className="mt-2 w-full accent-gv-amber"
            min={0}
            max={1}
            step={0.01}
            value={metronome.volume}
            onChange={(event) => setMetronome({ volume: Number(event.target.value) })}
          />
        </label>
      </div>

      <div className="mt-4 flex items-center gap-2" aria-live="polite">
        {beats.map((beat) => (
          <span
            key={beat}
            className={`h-3 w-3 rounded-full transition-colors ${
              metronome.running && metronome.beat === beat
                ? beat === 0
                  ? 'bg-gv-amber'
                  : 'bg-gv-green'
                : 'bg-gv-line'
            }`}
          />
        ))}
        <span className="ml-2 text-xs text-gv-muted">
          {metronome.running
            ? `Compás · pulso ${metronome.beat >= 0 ? metronome.beat + 1 : '—'}/${metronome.beatsPerBar}`
            : 'Detenido'}
        </span>
      </div>
    </section>
  );
}
