import { PARAM_SPECS } from '../../audio/effects/paramSpecs';
import { midiTargetEquals } from '../../audio/midi/mappings';
import { useStudioStore } from '../../stores/studioStore';
import type { MidiLearnTarget, ParamSpec } from '../../types';
import { MODULE_LABEL } from '../chain/moduleLabels';

const PARAM_LABEL: Record<string, string> = {
  threshold: 'Umbral',
  attack: 'Ataque',
  release: 'Release',
  ratio: 'Ratio',
  makeupGain: 'Ganancia de compensación',
  drive: 'Drive',
  gain: 'Ganancia',
  tone: 'Tono',
  level: 'Nivel',
  decay: 'Decay',
  mix: 'Mezcla',
  rate: 'Velocidad',
  depth: 'Profundidad',
  bass: 'Graves',
  middle: 'Medios',
  treble: 'Agudos',
  master: 'Volumen master',
};

function labelFor(spec: ParamSpec): string {
  if (PARAM_LABEL[spec.name]) return PARAM_LABEL[spec.name]!;
  return spec.name
    .replace(/^band(\d)(Frequency|Gain|Q)$/, 'Banda $1 · $2')
    .replace('Frequency', 'Frecuencia')
    .replace('Gain', 'Ganancia');
}

function stepFor(spec: ParamSpec): number {
  const min = spec.min ?? 0;
  const max = spec.max ?? 1;
  const range = max - min;
  if (spec.unit === 'Hz') return Math.max(1, Math.round(range / 200));
  if (range <= 1) return 0.01;
  if (range <= 30) return 0.1;
  return 1;
}

function formatValue(value: number, spec: ParamSpec): string {
  const precision = stepFor(spec) < 1 ? 2 : 0;
  return `${value.toFixed(precision)}${spec.unit ? ` ${spec.unit}` : ''}`;
}

export default function ModulePanel() {
  const chain = useStudioStore((state) => state.chain);
  const setParam = useStudioStore((state) => state.setParam);
  const setBypass = useStudioStore((state) => state.setBypass);
  const midi = useStudioStore((state) => state.midi);
  const startMidiLearn = useStudioStore((state) => state.startMidiLearn);
  const cancelMidiLearn = useStudioStore((state) => state.cancelMidiLearn);

  const selected = chain.modules.find((module) => module.id === chain.selectedModuleId);
  if (!selected) {
    return (
      <section className="gv-panel p-5" aria-label="Parámetros del módulo">
        <p className="gv-title">Módulo</p>
        <p className="mt-2 text-sm text-gv-muted">
          Selecciona un módulo de la cadena para ajustar sus parámetros.
        </p>
      </section>
    );
  }

  if (
    selected.type === 'amp-clean' ||
    selected.type === 'amp-crunch' ||
    selected.type === 'amp-high-gain' ||
    selected.type === 'cabinet'
  ) {
    const isAmp = selected.type !== 'cabinet';
    return (
      <section className="gv-panel p-5" aria-label={`Parámetros de ${MODULE_LABEL[selected.type]}`}>
        <p className="gv-title">Módulo seleccionado</p>
        <h2 className="mt-1 text-lg font-semibold">{MODULE_LABEL[selected.type]}</h2>
        <p className="mt-3 text-sm text-gv-muted">
          {isAmp
            ? 'Este amplificador se controla desde su chasis físico en el escenario de amplificación: perillas, interruptor de encendido y modelo visual.'
            : 'El gabinete se controla desde la franja de gabinete del escenario de amplificación: IR, formato, nivel e importación.'}
        </p>
        <p className="mt-2 text-xs text-gv-muted">
          El orden de la cadena, el encendido y la eliminación del módulo siguen disponibles en la cadena.
        </p>
      </section>
    );
  }

  const specs = PARAM_SPECS[selected.type];
  const numericSpecs = specs.filter((spec) => spec.type === 'number');

  return (
    <section className="gv-panel p-5" aria-label={`Parámetros de ${MODULE_LABEL[selected.type]}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="gv-title">Módulo seleccionado</p>
          <h2 className="mt-1 text-lg font-semibold">{MODULE_LABEL[selected.type]}</h2>
        </div>
        <label className="flex items-center gap-2 text-sm text-gv-muted">
          <input
            type="checkbox"
            checked={selected.enabled}
            onChange={(event) => setBypass(selected.id, event.target.checked)}
          />
          {selected.enabled ? 'Activo' : 'Bypass'}
        </label>
      </div>

      {specs.length === 0 ? (
        <p className="mt-4 text-sm text-gv-muted">Este módulo aún no expone parámetros en esta etapa.</p>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {numericSpecs.map((spec) => {
            const rawValue = selected.params[spec.name] ?? spec.default;
            const value = Number(rawValue);
            const min = spec.min ?? 0;
            const max = spec.max ?? 1;
            const inputId = `param-${selected.id}-${spec.name}`;
            const target: MidiLearnTarget = {
              kind: 'module',
              moduleId: selected.id,
              param: spec.name,
            };
            const mapping = midi.mappings.find((candidate) =>
              midiTargetEquals(candidate.target, target),
            );
            const learning =
              midi.learning !== null && midiTargetEquals(midi.learning.target, target);
            const paramLabel = labelFor(spec);
            return (
              <div key={spec.name}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <label htmlFor={inputId} className="text-gv-text">
                    {paramLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <output htmlFor={inputId} className="tabular-nums text-gv-amber">
                      {formatValue(Number.isFinite(value) ? value : min, spec)}
                    </output>
                    <button
                      type="button"
                      className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wide disabled:opacity-30 ${
                        learning
                          ? 'border-gv-amber bg-gv-amber/15 text-gv-amber'
                          : 'border-gv-line text-gv-muted hover:text-gv-text'
                      }`}
                      disabled={!midi.enabled}
                      title={
                        midi.enabled
                          ? 'Aprender un control MIDI para este parámetro'
                          : 'Activa MIDI en el panel MIDI para asignar controles'
                      }
                      aria-label={`Aprender MIDI para ${paramLabel}`}
                      onClick={() => {
                        if (learning) {
                          cancelMidiLearn();
                        } else {
                          startMidiLearn(
                            target,
                            `${MODULE_LABEL[selected.type]} · ${paramLabel}`,
                          );
                        }
                      }}
                    >
                      {learning ? 'Esperando…' : mapping ? `CC ${mapping.cc}` : 'MIDI'}
                    </button>
                  </div>
                </div>
                <input
                  id={inputId}
                  type="range"
                  className="mt-2 w-full accent-gv-amber"
                  min={min}
                  max={max}
                  step={stepFor(spec)}
                  value={Number.isFinite(value) ? value : min}
                  onChange={(event) => setParam(selected.id, spec.name, Number(event.target.value))}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
