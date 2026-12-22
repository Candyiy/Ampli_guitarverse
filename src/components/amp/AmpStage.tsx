import { useEffect, useState, type ReactNode } from 'react';
import {
  AMP_MODELS,
  AMP_MODEL_IDS,
  CABINET_SIZES,
  isCabinetSize,
  resolveAmpModel,
  voicingForType,
  type AmpModelId,
  type CabinetSize,
} from '../../audio/effects/ampModels';
import { PARAM_SPECS } from '../../audio/effects/paramSpecs';
import { midiTargetEquals } from '../../audio/midi/mappings';
import { useStudioStore } from '../../stores/studioStore';
import type { MidiLearnTarget, ModuleState, ModuleType, ParamSpec } from '../../types';
import { MODULE_LABEL } from '../chain/moduleLabels';
import AmpCabinet, { CornerProtectors, Screws, SpeakerBaffle } from './AmpCabinet';
import Knob from './Knob';

const AMP_TYPES: ModuleType[] = ['amp-clean', 'amp-crunch', 'amp-high-gain'];
const CONE_ANIMATION_KEY = 'gv.coneAnimation';

interface KnobDefinition {
  name: string;
  label: string;
  group: 'preamp' | 'eq' | 'output';
}

const KNOB_LAYOUT: KnobDefinition[] = [
  { name: 'gain', label: 'GAIN', group: 'preamp' },
  { name: 'volume', label: 'VOLUME', group: 'preamp' },
  { name: 'bass', label: 'BASS', group: 'eq' },
  { name: 'middle', label: 'MIDDLE', group: 'eq' },
  { name: 'treble', label: 'TREBLE', group: 'eq' },
  { name: 'presence', label: 'PRESENCE', group: 'eq' },
  { name: 'resonance', label: 'RESONANCE', group: 'eq' },
  { name: 'master', label: 'MASTER', group: 'output' },
  { name: 'reverb', label: 'REVERB', group: 'output' },
];

const GROUP_TITLE: Record<KnobDefinition['group'], string> = {
  preamp: 'PREAMP',
  eq: 'ECUALIZADOR',
  output: 'SALIDA',
};

function isAmpModule(module: ModuleState): boolean {
  return AMP_TYPES.includes(module.type);
}

function stepFor(spec: ParamSpec): number {
  const min = spec.min ?? 0;
  const max = spec.max ?? 1;
  const range = max - min;
  return range <= 1 ? 0.01 : 0.1;
}

function formatUnit(value: number, spec: ParamSpec): string {
  const unit = spec.unit ?? '';
  const min = spec.min ?? 0;
  const max = spec.max ?? 1;
  if (unit === '%') {
    const range = max - min;
    const percentage = range <= 1 ? value * 100 : value;
    return `${percentage.toFixed(0)} %`;
  }
  if (unit === 'dB') {
    return `${value >= 0 ? '+' : ''}${value.toFixed(1)} dB`;
  }
  return `${value.toFixed(1)}${unit ? ` ${unit}` : ''}`;
}

function specFor(type: ModuleType, name: string): ParamSpec {
  const spec = PARAM_SPECS[type].find((candidate) => candidate.name === name);
  if (spec) return spec;
  return {
    name,
    type: 'number',
    min: 0,
    max: 1,
    default: 0,
    unit: '%',
  };
}

function useMidiChip() {
  const midi = useStudioStore((state) => state.midi);
  const startMidiLearn = useStudioStore((state) => state.startMidiLearn);
  const cancelMidiLearn = useStudioStore((state) => state.cancelMidiLearn);

  return (module: ModuleState, paramName: string, paramLabel: string): ReactNode => {
    const target: MidiLearnTarget = {
      kind: 'module',
      moduleId: module.id,
      param: paramName,
    };
    const mapping = midi.mappings.find((candidate) => midiTargetEquals(candidate.target, target));
    const learning =
      midi.learning !== null && midiTargetEquals(midi.learning.target, target);
    if (!midi.enabled && !mapping && !learning) return null;
    return (
      <button
        type="button"
        className={`gv-midi-chip ${learning ? 'is-learning' : ''}`}
        disabled={!midi.enabled}
        title={
          midi.enabled
            ? 'Aprender un control MIDI para esta perilla'
            : 'Activa MIDI en el panel MIDI para asignar controles'
        }
        aria-label={`Aprender MIDI para ${paramLabel}`}
        onClick={() => {
          if (learning) {
            cancelMidiLearn();
          } else {
            startMidiLearn(target, `${MODULE_LABEL[module.type]} · ${paramLabel}`);
          }
        }}
      >
        {learning ? '…' : mapping ? `CC${mapping.cc}` : 'MIDI'}
      </button>
    );
  };
}

export default function AmpStage() {
  const chain = useStudioStore((state) => state.chain);
  const setParam = useStudioStore((state) => state.setParam);
  const setBypass = useStudioStore((state) => state.setBypass);
  const addModule = useStudioStore((state) => state.addModule);
  const selectModule = useStudioStore((state) => state.selectModule);
  const irResources = useStudioStore((state) => state.irResources);
  const importIr = useStudioStore((state) => state.importIr);
  const renderMidiChip = useMidiChip();

  const [animateCones, setAnimateCones] = useState(true);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(CONE_ANIMATION_KEY);
      if (stored === 'off') setAnimateCones(false);
    } catch {
      // localStorage no disponible: se mantiene la animación por defecto.
    }
  }, []);

  const toggleCones = (): void => {
    setAnimateCones((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(CONE_ANIMATION_KEY, next ? 'on' : 'off');
      } catch {
        // Sin persistencia.
      }
      return next;
    });
  };

  const amps = chain.modules.filter(isAmpModule);
  const cabinet = chain.modules.find((module) => module.type === 'cabinet') ?? null;

  if (amps.length === 0) {
    return (
      <section className="gv-amp-stage gv-amp-stage--empty" aria-label="Amplificador">
        <div className="gv-amp-empty">
          <p className="gv-amp-kicker">GUITARVERSE · Amplificación</p>
          <h2>Sin amplificador en la cadena</h2>
          <p>
            {chain.modules.length === 0
              ? 'Autoriza la entrada de audio para cargar la cadena por defecto con amplificador y gabinete.'
              : 'Añade un amplificador para ver y controlar su chasis, perillas y altavoces.'}
          </p>
          {chain.modules.length > 0 ? (
            <div className="gv-amp-empty__actions">
              {AMP_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className="gv-amp-add"
                  onClick={() => addModule(type)}
                >
                  + {MODULE_LABEL[type]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  const selectedAmp =
    amps.find((module) => module.id === chain.selectedModuleId) ?? amps[0]!;
  const model = resolveAmpModel(selectedAmp.params.model, selectedAmp.type);
  const powerOn = selectedAmp.enabled;
  const cabinetSize: CabinetSize = cabinet && isCabinetSize(cabinet.params.size)
    ? cabinet.params.size
    : model.cabinet;
  const conesPowered = powerOn && (cabinet ? cabinet.enabled : true);
  const activeIrId = cabinet ? String(cabinet.params.irId ?? '') : '';
  const activeIr = irResources.find((resource) => resource.id === activeIrId);

  const applyModel = (modelId: AmpModelId): void => {
    if (!powerOn) return;
    const definition = AMP_MODELS[modelId];
    const voicing = voicingForType(definition, selectedAmp.type);
    setParam(selectedAmp.id, 'model', modelId);
    setParam(selectedAmp.id, 'gain', voicing.gain);
    setParam(selectedAmp.id, 'volume', voicing.volume);
    setParam(selectedAmp.id, 'bass', voicing.bass);
    setParam(selectedAmp.id, 'middle', voicing.middle);
    setParam(selectedAmp.id, 'treble', voicing.treble);
    setParam(selectedAmp.id, 'presence', voicing.presence);
    setParam(selectedAmp.id, 'resonance', voicing.resonance);
    setParam(selectedAmp.id, 'master', voicing.master);
    setParam(selectedAmp.id, 'reverb', voicing.reverb);
    if (cabinet) setParam(cabinet.id, 'size', definition.cabinet);
  };

  const renderKnob = (definition: KnobDefinition): ReactNode => {
    const spec = specFor(selectedAmp.type, definition.name);
    const raw = selectedAmp.params[definition.name];
    const value = Number(raw ?? spec.default);
    const min = spec.min ?? 0;
    const max = spec.max ?? 1;
    const defaultValue = Number(spec.default);
    return (
      <Knob
        key={definition.name}
        id={`amp-${selectedAmp.id}-${definition.name}`}
        label={definition.label}
        value={Number.isFinite(value) ? value : defaultValue}
        min={min}
        max={max}
        defaultValue={defaultValue}
        step={stepFor(spec)}
        disabled={!powerOn}
        onChange={(next) => setParam(selectedAmp.id, definition.name, next)}
        formatValueText={(current) => formatUnit(current, spec)}
        midiSlot={renderMidiChip(selectedAmp, definition.name, definition.label)}
      />
    );
  };

  return (
    <section
      className={`gv-amp-stage gv-skin-${model.id} ${powerOn ? 'is-powered' : 'is-standby'}`}
      aria-label={`Amplificador ${model.name}`}
    >
      <header className="gv-amp-stage__bar">
        <div className="gv-amp-stage__heading">
          <p className="gv-amp-kicker">GUITARVERSE · Amplificación</p>
          <h2 className="gv-amp-stage__title">{model.name}</h2>
          <p className="gv-amp-stage__subtitle">{model.subtitle}</p>
        </div>
        <div className="gv-amp-stage__tools">
          <button
            type="button"
            role="switch"
            aria-checked={animateCones}
            className={`gv-stage-toggle ${animateCones ? 'is-on' : ''}`}
            onClick={toggleCones}
          >
            <span className="gv-stage-toggle__dot" aria-hidden="true" />
            Animación de conos
          </button>
          <span className={`gv-stage-status ${powerOn ? 'is-on' : 'is-off'}`}>
            {powerOn ? 'ENCENDIDO' : 'EN ESPERA'}
          </span>
        </div>
      </header>

      <div className="gv-model-bar" role="group" aria-label="Modelos de amplificador">
        {AMP_MODEL_IDS.map((modelId) => {
          const candidate = AMP_MODELS[modelId];
          const active = candidate.id === model.id;
          return (
            <button
              key={modelId}
              type="button"
              className={`gv-model-tab ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              disabled={!powerOn && !active}
              onClick={() => applyModel(modelId)}
              title={candidate.subtitle}
            >
              <span className="gv-model-tab__name">{candidate.name}</span>
              <span className="gv-model-tab__hint">{candidate.form === 'combo' ? 'Combo' : 'Cabezal'}</span>
            </button>
          );
        })}
      </div>

      {amps.length > 1 ? (
        <div className="gv-amp-tabs" role="tablist" aria-label="Amplificadores en la cadena">
          {amps.map((module) => {
            const label = resolveAmpModel(module.params.model, module.type).name;
            const selected = module.id === selectedAmp.id;
            return (
              <button
                key={module.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`gv-amp-tab ${selected ? 'is-active' : ''}`}
                onClick={() => selectModule(module.id)}
              >
                {label}
                {!module.enabled ? ' · OFF' : ''}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="gv-rig">
        <div className={`gv-amp gv-amp--${model.form} ${powerOn ? 'is-on' : 'is-off'}`}>
          <div className="gv-amp__handle" aria-hidden="true">
            <span className="gv-amp__handle-strap" />
          </div>
          <div className="gv-amp__shell">
            <CornerProtectors />
            <Screws />
            <div className="gv-amp__panel">
              <div className="gv-amp__brand">
                <span className="gv-amp__logo">GUITARVERSE</span>
                <span className="gv-amp__model-name">{model.name}</span>
                <span className="gv-amp__series">
                  Original Series · {model.form === 'combo' ? 'Combo' : 'Head'} · {cabinetSize}
                </span>
              </div>

              <div className="gv-amp__controls" role="group" aria-label="Controles del amplificador">
                {(['preamp', 'eq', 'output'] as const).map((group) => (
                  <div className="gv-knob-group" key={group}>
                    <div className="gv-knob-group__knobs">
                      {KNOB_LAYOUT.filter((item) => item.group === group).map(renderKnob)}
                    </div>
                    <span className="gv-knob-group__title">{GROUP_TITLE[group]}</span>
                  </div>
                ))}
              </div>

              <div className="gv-amp__utility">
                <div className="gv-jewel-wrap">
                  <span
                    className={`gv-jewel ${powerOn ? 'is-on' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="gv-amp__caption">PILOT</span>
                </div>
                <PowerSwitch powerOn={powerOn} modelName={model.name} onToggle={() => setBypass(selectedAmp.id, !powerOn)} />
                <div className="gv-jack-wrap">
                  <div className="gv-jack" aria-hidden="true">
                    <span className="gv-jack__nut" />
                    <span className="gv-jack__hole" />
                  </div>
                  <span className="gv-amp__caption">INPUT 6.35</span>
                </div>
              </div>
            </div>

            {model.form === 'combo' ? (
              <div className="gv-amp__combo">
                <div className="gv-amp__combo-cloth">
                  <SpeakerBaffle
                    size={cabinetSize}
                    powered={conesPowered}
                    animate={animateCones}
                    tweeter={model.id === 'acoustic-amp'}
                    className="gv-amp__combo-baffle"
                  />
                  <div className="gv-amp__combo-logo" aria-hidden="true">
                    GUITARVERSE
                  </div>
                </div>
                <div className="gv-amp__combo-foot">
                  <span className="gv-amp__combo-tag">
                    {!cabinet
                      ? 'ALTAVOZ VISUAL · SIN IR'
                      : model.id === 'acoustic-amp'
                        ? 'ACOUSTIC · 1x10 + TWEETER'
                        : `${cabinetSize.toUpperCase()} SPEAKER`}
                  </span>
                  <span className="gv-amp__combo-serial">SERIE GV · DISEÑO ORIGINAL</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {model.form === 'head' ? (
          <AmpCabinet
            size={cabinetSize}
            powered={conesPowered}
            animate={animateCones}
            decorative={!cabinet}
            className="gv-rig__cab"
          />
        ) : null}
      </div>

      <div className="gv-cab-strip" aria-label="Gabinete y respuesta impulsiva">
        <div className="gv-cab-strip__info">
          <span className="gv-cab-strip__kicker">GABINETE</span>
          <strong>{cabinetSize}</strong>
          <span>
            {cabinet
              ? activeIr
                ? `${activeIr.name} · ${activeIr.channels} canal(es) · ${activeIr.durationSec.toFixed(2)} s`
                : activeIrId || 'Sin IR seleccionada'
              : 'Sin módulo de gabinete en la cadena'}
          </span>
        </div>

        {cabinet ? (
          <>
            <button
              type="button"
              role="switch"
              aria-checked={cabinet.enabled}
              className={`gv-ir-toggle ${cabinet.enabled ? 'is-on' : ''}`}
              onClick={() => setBypass(cabinet.id, !cabinet.enabled)}
              title="Activar o desactivar el procesado del gabinete (IR)"
            >
              <span className="gv-stage-toggle__dot" aria-hidden="true" />
              IR {cabinet.enabled ? 'ON' : 'OFF'}
            </button>
            <label className="gv-field">
              <span>Respuesta impulsiva</span>
              <select
                value={activeIrId}
                disabled={!powerOn}
                onChange={(event) => setParam(cabinet.id, 'irId', event.target.value)}
              >
                {irResources.map((resource) => (
                  <option key={resource.id} value={resource.id}>
                    {resource.name}
                    {resource.builtin ? ' · incluida' : ' · usuario'}
                  </option>
                ))}
              </select>
            </label>
            <label className="gv-field gv-field--size">
              <span>Formato</span>
              <select
                value={cabinetSize}
                disabled={!powerOn}
                onChange={(event) => setParam(cabinet.id, 'size', event.target.value)}
              >
                {CABINET_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <div className="gv-cab-strip__knob">
              <Knob
                id={`cab-${cabinet.id}-level`}
                label="LEVEL"
                value={Number(cabinet.params.level ?? 0)}
                min={-24}
                max={6}
                defaultValue={0}
                step={0.1}
                disabled={!powerOn}
                onChange={(next) => setParam(cabinet.id, 'level', next)}
                formatValueText={(current) => formatUnit(current, specFor('cabinet', 'level'))}
                midiSlot={renderMidiChip(cabinet, 'level', 'Nivel de gabinete')}
              />
            </div>
            <details className="gv-ir-import">
              <summary>Importar IR (.wav)</summary>
              <div className="gv-ir-import__body">
                <input
                  type="file"
                  accept=".wav,audio/wav"
                  aria-label="Importar respuesta impulsiva de usuario (.wav)"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) importIr(file);
                    event.target.value = '';
                  }}
                />
                <p>
                  WAV PCM 16/24 bits, mono o estéreo, máximo 5 s y 10 MB. La licencia y el origen son
                  responsabilidad del usuario.{' '}
                  <a href="/ir/LICENSES.md" target="_blank" rel="noreferrer">
                    Manifiesto de licencias
                  </a>
                  .
                </p>
              </div>
            </details>
          </>
        ) : (
          <button type="button" className="gv-amp-add" onClick={() => addModule('cabinet')}>
            + Añadir gabinete IR
          </button>
        )}
      </div>
    </section>
  );
}

interface PowerSwitchProps {
  powerOn: boolean;
  modelName: string;
  onToggle: () => void;
}

function PowerSwitch({ powerOn, modelName, onToggle }: PowerSwitchProps) {
  return (
    <div className="gv-power-wrap">
      <span className="gv-amp__caption">POWER</span>
      <button
        type="button"
        role="switch"
        aria-checked={powerOn}
        aria-label={`Encendido del amplificador ${modelName}`}
        className={`gv-power ${powerOn ? 'is-on' : ''}`}
        onClick={onToggle}
        title={powerOn ? 'Apagar amplificador (silencio, conserva ajustes)' : 'Encender amplificador'}
      >
        <span className="gv-power__rocker">
          <span className="gv-power__mark gv-power__mark--on">I</span>
          <span className="gv-power__mark gv-power__mark--off">O</span>
        </span>
      </button>
      <span className="gv-power-state">{powerOn ? 'ON' : 'OFF'}</span>
    </div>
  );
}
