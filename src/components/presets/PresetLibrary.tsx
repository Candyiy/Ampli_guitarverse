import { useEffect, useState } from 'react';
import { useStudioStore } from '../../stores/studioStore';

function formatDate(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return iso;
  return new Date(time).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
}

export default function PresetLibrary({ online = false }: { online?: boolean } = {}) {
  const presets = useStudioStore((state) => state.presets);
  const selectedPresetId = useStudioStore((state) => state.selectedPresetId);
  const loadPresets = useStudioStore((state) => state.loadPresets);
  const saveCurrentPreset = useStudioStore((state) => state.saveCurrentPreset);
  const updatePreset = useStudioStore((state) => state.updatePreset);
  const loadPreset = useStudioStore((state) => state.loadPreset);
  const deletePreset = useStudioStore((state) => state.deletePreset);
  const duplicatePreset = useStudioStore((state) => state.duplicatePreset);
  const renamePreset = useStudioStore((state) => state.renamePreset);
  const exportPresetJson = useStudioStore((state) => state.exportPresetJson);
  const importPresetJson = useStudioStore((state) => state.importPresetJson);

  const [newName, setNewName] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const selectedPreset = presets.find((preset) => preset.id === selectedPresetId);

  useEffect(() => {
    void loadPresets();
  }, [loadPresets]);

  useEffect(() => {
    setRenameValue(selectedPreset?.name ?? '');
  }, [selectedPreset?.id]);

  const handleExport = (id: string): void => {
    const json = exportPresetJson(id);
    if (!json) return;
    const preset = presets.find((item) => item.id === id);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(preset?.name ?? 'preset').replace(/[^\w-]+/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImport = (file: File): void => {
    void file.text().then((text) => importPresetJson(text));
  };

  return (
    <section id="presets" className="gv-panel p-5" aria-label="Biblioteca de presets">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="gv-title">Presets</p>
          <h2 className="mt-1 text-lg font-semibold">{online ? 'Mis presets en la nube' : 'Biblioteca local'}</h2>
        </div>
        <span className="text-xs text-gv-muted">{online ? 'Cuenta privada · Las IR personalizadas son locales' : 'Solo en este navegador'}</span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[220px] flex-1 text-sm">
          <span className="text-gv-muted">Nombre del preset</span>
          <input
            type="text"
            value={newName}
            maxLength={60}
            placeholder="Mi sonido crunch"
            className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-gv-text"
            onChange={(event) => setNewName(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="rounded-lg bg-gv-amber px-4 py-2 text-sm font-semibold text-gv-bg disabled:opacity-40"
          disabled={newName.trim().length === 0}
          onClick={() => {
            const name = newName.trim();
            if (!name) return;
            void saveCurrentPreset(name).then((saved) => {
              if (saved) setNewName('');
            });
          }}
        >
          Guardar actual
        </button>
        <label className="text-sm">
          <span className="sr-only">Importar preset JSON</span>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Importar preset JSON"
            className="block max-w-[230px] text-xs text-gv-muted file:mr-3 file:rounded-lg file:border-0 file:bg-gv-line file:px-3 file:py-2 file:text-xs file:font-semibold file:text-gv-text"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) handleImport(file);
              event.target.value = '';
            }}
          />
        </label>
      </div>

      {presets.length === 0 ? (
        <p className="mt-5 text-sm text-gv-muted">
          Aún no hay presets guardados. Configura la cadena y guarda el estado actual.
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {presets.map((preset) => {
            const isSelected = preset.id === selectedPresetId;
            return (
              <li
                key={preset.id}
                className={`rounded-lg border p-4 ${
                  isSelected ? 'border-gv-amber/70 bg-gv-amber/10' : 'border-gv-line bg-gv-panel-2'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gv-text">{preset.name}</p>
                    <p className="mt-1 text-xs text-gv-muted">
                      {preset.chain.modules.length} módulo(s) · actualizado {formatDate(preset.updatedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded border border-gv-amber/60 px-2 py-1 text-xs font-semibold text-gv-amber"
                      onClick={() => loadPreset(preset.id)}
                    >
                      Cargar
                    </button>
                    {isSelected ? (
                      <button
                        type="button"
                        className="rounded border border-gv-line px-2 py-1 text-xs"
                        onClick={() => void updatePreset(preset.id)}
                      >
                        Sobrescribir
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="rounded border border-gv-line px-2 py-1 text-xs"
                      onClick={() => void duplicatePreset(preset.id)}
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      className="rounded border border-gv-line px-2 py-1 text-xs"
                      onClick={() => handleExport(preset.id)}
                    >
                      Exportar
                    </button>
                    <button
                      type="button"
                      className="rounded border border-gv-red/50 px-2 py-1 text-xs text-gv-red"
                      onClick={() => void deletePreset(preset.id)}
                    >
                      Eliminar
                    </button>
                  </div>
                </div>

                {isSelected ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-gv-line pt-3">
                    <label className="min-w-[200px] flex-1 text-xs">
                      <span className="text-gv-muted">Renombrar preset seleccionado</span>
                      <input
                        type="text"
                        value={renameValue}
                        maxLength={60}
                        className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel px-3 py-1.5 text-sm text-gv-text"
                        onChange={(event) => setRenameValue(event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="rounded border border-gv-line px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                      disabled={
                        renameValue.trim().length === 0 || renameValue.trim() === preset.name
                      }
                      onClick={() => void renamePreset(preset.id, renameValue.trim())}
                    >
                      Renombrar
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
