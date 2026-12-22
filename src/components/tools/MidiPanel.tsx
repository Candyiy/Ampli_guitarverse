import { useStudioStore } from '../../stores/studioStore';

export default function MidiPanel() {
  const midi = useStudioStore((state) => state.midi);
  const enableMidi = useStudioStore((state) => state.enableMidi);
  const disableMidi = useStudioStore((state) => state.disableMidi);
  const selectMidiInput = useStudioStore((state) => state.selectMidiInput);
  const cancelMidiLearn = useStudioStore((state) => state.cancelMidiLearn);
  const removeMidiMapping = useStudioStore((state) => state.removeMidiMapping);
  const clearMidiMappings = useStudioStore((state) => state.clearMidiMappings);

  return (
    <section className="gv-panel p-5" aria-label="MIDI">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="gv-title">Control · MIDI</p>
          <h2 className="mt-1 text-lg font-semibold">Aprendizaje de controles CC</h2>
        </div>
        <button
          type="button"
          className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40 ${
            midi.enabled ? 'border border-gv-line' : 'bg-gv-amber text-gv-bg'
          }`}
          disabled={!midi.supported}
          onClick={() => (midi.enabled ? disableMidi() : enableMidi())}
        >
          {midi.enabled ? 'Desactivar MIDI' : 'Activar MIDI'}
        </button>
      </div>

      {!midi.supported ? (
        <p className="mt-3 text-sm text-gv-amber">
          Este navegador no expone Web MIDI. En Chrome o Edge de escritorio en HTTPS o localhost
          puede solicitarse permiso para entradas MIDI locales.
        </p>
      ) : (
        <p className="mt-2 text-xs text-gv-muted">
          Los mensajes MIDI se procesan localmente en el navegador. Pulsa «MIDI» junto a un
          parámetro del módulo o del nivel maestro y mueve un control CC para asignarlo.
        </p>
      )}

      {midi.enabled ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-gv-muted">Entrada MIDI</span>
            <select
              className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-gv-text"
              value={midi.selectedInputId ?? ''}
              onChange={(event) => selectMidiInput(event.target.value || null)}
            >
              <option value="">Todas las entradas ({midi.inputs.length})</option>
              {midi.inputs.map((input) => (
                <option key={input.id} value={input.id}>
                  {input.name}
                </option>
              ))}
            </select>
          </label>

          <div>
            <p className="text-sm text-gv-muted">Estado de aprendizaje</p>
            {midi.learning ? (
              <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-gv-amber/50 bg-gv-amber/10 px-3 py-2 text-sm">
                <span className="text-gv-text">
                  Mueve un control CC para <strong>{midi.learning.label}</strong>
                </span>
                <button
                  type="button"
                  className="rounded border border-gv-line px-2 py-1 text-xs"
                  onClick={cancelMidiLearn}
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <p className="mt-1 text-sm text-gv-muted">Sin aprendizaje activo.</p>
            )}
          </div>
        </div>
      ) : null}

      {midi.lastMessage ? (
        <p className="mt-3 text-xs tabular-nums text-gv-muted" aria-live="polite">
          Último mensaje: <span className="text-gv-text">{midi.lastMessage}</span>
        </p>
      ) : null}

      <div className="mt-4 border-t border-gv-line pt-4">
        <div className="flex items-center justify-between gap-3">
          <p className="gv-title">Asignaciones ({midi.mappings.length})</p>
          {midi.mappings.length > 0 ? (
            <button
              type="button"
              className="rounded border border-gv-red/50 px-2 py-1 text-xs text-gv-red"
              onClick={clearMidiMappings}
            >
              Borrar todas
            </button>
          ) : null}
        </div>
        {midi.mappings.length === 0 ? (
          <p className="mt-2 text-sm text-gv-muted">
            Aún no hay controles MIDI asignados.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {midi.mappings.map((mapping) => (
              <li
                key={mapping.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-sm"
              >
                <span className="text-gv-text">{mapping.label}</span>
                <span className="text-xs tabular-nums text-gv-muted">
                  CC {mapping.cc} · canal {mapping.channel}
                </span>
                <button
                  type="button"
                  className="rounded border border-gv-line px-2 py-1 text-xs"
                  aria-label={`Eliminar asignación MIDI de ${mapping.label}`}
                  onClick={() => removeMidiMapping(mapping.id)}
                >
                  Eliminar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
