import type { ModuleState, ParamValue } from '../../types';
import type { IrLibrary } from '../cabinets/irLibrary';
import { dbToGain } from '../dsp/numerics';
import { sanitizeParam } from '../dsp/safety';
import { makeSaturationCurve } from '../dsp/shaping';
import { defaultParamsFor, PARAM_SPECS } from './paramSpecs';
import type { DspModule } from './types';
import { ensureWorklets } from './workletRegistry';

/** Impulso corto tipo muelle/placa para el reverb incorporado del amplificador. */
function createSpringImpulse(context: AudioContext, seconds = 1.3): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const buffer = context.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  let seed = 0x9e3779b9;
  const nextRandom = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let index = 0; index < length; index += 1) {
    const t = index / length;
    // Pre-delay muy corto y cola exponencial con reflexiones tempranas.
    const envelope = Math.exp(-t * 4.2) * (index < rate * 0.012 ? index / (rate * 0.012) : 1);
    const noise = nextRandom() * 2 - 1;
    const flutter = 0.65 + 0.35 * Math.sin(index * 0.045);
    data[index] = noise * envelope * flutter * 0.6;
  }
  return buffer;
}

function rampAudioParam(
  context: AudioContext,
  param: AudioParam,
  value: number,
  smoothMs = 10,
): void {
  if (!Number.isFinite(value)) return;
  const now = context.currentTime;
  const seconds = Math.max(0.001, smoothMs / 1000);
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + seconds);
}

function createBypass(
  context: AudioContext,
  processorInput: AudioNode,
  processorOutput: AudioNode,
  passDryWhenBypassed = true,
): { input: GainNode; output: GainNode; nodes: AudioNode[]; setBypass: (enabled: boolean) => void } {
  const input = context.createGain();
  const output = context.createGain();
  const dry = context.createGain();
  const wet = context.createGain();

  dry.gain.value = passDryWhenBypassed ? 1 : 0;
  wet.gain.value = 0;

  input.connect(dry);
  dry.connect(output);
  input.connect(processorInput);
  processorOutput.connect(wet);
  wet.connect(output);

  return {
    input,
    output,
    nodes: [input, output, dry, wet],
    setBypass(enabled) {
      // Rampa suave en ambos sentidos para evitar clics al encender/apagar.
      const dryTarget = enabled ? 0 : passDryWhenBypassed ? 1 : 0;
      rampAudioParam(context, dry.gain, dryTarget, 25);
      rampAudioParam(context, wet.gain, enabled ? 1 : 0, 25);
    },
  };
}

interface ModuleParts {
  processorInput: AudioNode;
  processorOutput: AudioNode;
  nodes: AudioNode[];
  apply: (name: string, value: ParamValue, smoothMs: number) => void;
  dispose?: () => void;
}

function assemble(
  context: AudioContext,
  state: ModuleState,
  parts: ModuleParts,
  options: { passDryWhenBypassed?: boolean } = {},
): DspModule {
  const params: Record<string, ParamValue> = {
    ...defaultParamsFor(state.type),
    ...state.params,
  };
  const bypass = createBypass(
    context,
    parts.processorInput,
    parts.processorOutput,
    options.passDryWhenBypassed ?? true,
  );
  let enabled = state.enabled;

  const module: DspModule = {
    id: state.id,
    type: state.type,
    input: bypass.input,
    output: bypass.output,
    setParam(name, value) {
      const spec = PARAM_SPECS[state.type].find((candidate) => candidate.name === name);
      if (!spec) return;
      const safe = sanitizeParam(value, spec);
      params[name] = safe;
      parts.apply(name, safe, spec.smoothMs ?? 10);
    },
    setBypass(next) {
      enabled = next;
      bypass.setBypass(next);
    },
    getState() {
      return {
        id: state.id,
        type: state.type,
        enabled,
        params: { ...params },
      };
    },
    dispose() {
      parts.dispose?.();
      for (const node of [...bypass.nodes, ...parts.nodes]) {
        try {
          node.disconnect();
        } catch {
          // Desconexión idempotente.
        }
      }
    },
  };

  for (const spec of PARAM_SPECS[state.type]) {
    module.setParam(spec.name, params[spec.name] ?? spec.default);
  }
  module.setBypass(enabled);
  return module;
}

export async function createModule(
  context: AudioContext,
  state: ModuleState,
  irLibrary?: IrLibrary,
): Promise<DspModule> {
  switch (state.type) {
    case 'noise-gate': {
      await ensureWorklets(context);
      const node = new AudioWorkletNode(context, 'guitarverse-gate');
      return assemble(context, state, {
        processorInput: node,
        processorOutput: node,
        nodes: [node],
        apply(name, value, smoothMs) {
          const param = node.parameters.get(name);
          if (param) rampAudioParam(context, param, Number(value), smoothMs);
        },
      });
    }

    case 'compressor': {
      const compressor = context.createDynamicsCompressor();
      const makeup = context.createGain();
      compressor.connect(makeup);
      return assemble(context, state, {
        processorInput: compressor,
        processorOutput: makeup,
        nodes: [compressor, makeup],
        apply(name, value, smoothMs) {
          const numeric = Number(value);
          switch (name) {
            case 'threshold':
              rampAudioParam(context, compressor.threshold, numeric, smoothMs);
              break;
            case 'ratio':
              rampAudioParam(context, compressor.ratio, numeric, smoothMs);
              break;
            case 'attack':
              rampAudioParam(context, compressor.attack, numeric / 1000, smoothMs);
              break;
            case 'release':
              rampAudioParam(context, compressor.release, numeric / 1000, smoothMs);
              break;
            case 'makeupGain':
              rampAudioParam(context, makeup.gain, dbToGain(numeric), smoothMs);
              break;
          }
        },
      });
    }

    case 'overdrive':
    case 'distortion': {
      const preGain = context.createGain();
      const shaper = context.createWaveShaper();
      const tone = context.createBiquadFilter();
      const level = context.createGain();

      shaper.oversample = '2x';
      tone.type = 'lowpass';
      tone.Q.value = 0.7;

      preGain.connect(shaper);
      shaper.connect(tone);
      tone.connect(level);

      const isOverdrive = state.type === 'overdrive';
      const driveName = isOverdrive ? 'drive' : 'gain';
      const driveScale = isOverdrive ? 4 : 8;

      return assemble(context, state, {
        processorInput: preGain,
        processorOutput: level,
        nodes: [preGain, shaper, tone, level],
        apply(name, value, smoothMs) {
          const numeric = Number(value);
          if (name === driveName) {
            rampAudioParam(context, preGain.gain, 1 + numeric * driveScale, smoothMs);
            shaper.curve = makeSaturationCurve(numeric);
          } else if (name === 'tone') {
            rampAudioParam(context, tone.frequency, numeric, smoothMs);
          } else if (name === 'level') {
            rampAudioParam(context, level.gain, dbToGain(numeric), smoothMs);
          }
        },
      });
    }

    case 'eq': {
      const filters = Array.from({ length: 5 }, () => {
        const filter = context.createBiquadFilter();
        filter.type = 'peaking';
        return filter;
      });
      for (let index = 0; index < filters.length - 1; index += 1) {
        filters[index]!.connect(filters[index + 1]!);
      }

      return assemble(context, state, {
        processorInput: filters[0]!,
        processorOutput: filters[filters.length - 1]!,
        nodes: filters,
        apply(name, value, smoothMs) {
          const match = /^band([1-5])(Frequency|Gain|Q)$/.exec(name);
          if (!match) return;
          const index = Number(match[1]) - 1;
          const filter = filters[index];
          if (!filter) return;
          const numeric = Number(value);
          if (match[2] === 'Frequency') rampAudioParam(context, filter.frequency, numeric, smoothMs);
          if (match[2] === 'Gain') rampAudioParam(context, filter.gain, numeric, smoothMs);
          if (match[2] === 'Q') rampAudioParam(context, filter.Q, numeric, smoothMs);
        },
      });
    }

    case 'amp-clean':
    case 'amp-crunch':
    case 'amp-high-gain': {
      const preGain = context.createGain();
      const shaper = context.createWaveShaper();
      const resonance = context.createBiquadFilter();
      const bass = context.createBiquadFilter();
      const middle = context.createBiquadFilter();
      const treble = context.createBiquadFilter();
      const presence = context.createBiquadFilter();
      const volume = context.createGain();
      const master = context.createGain();
      const drySend = context.createGain();
      const wetSend = context.createGain();
      const reverb = context.createConvolver();
      const sum = context.createGain();

      shaper.oversample = '2x';
      resonance.type = 'lowshelf';
      resonance.frequency.value = 110;
      bass.type = 'lowshelf';
      bass.frequency.value = 220;
      middle.type = 'peaking';
      middle.frequency.value = 900;
      middle.Q.value = 0.8;
      treble.type = 'highshelf';
      treble.frequency.value = 3200;
      presence.type = 'highshelf';
      presence.frequency.value = 4200;
      drySend.gain.value = 1;
      wetSend.gain.value = 0;
      reverb.normalize = true;
      reverb.buffer = createSpringImpulse(context);

      preGain.connect(shaper);
      shaper.connect(resonance);
      resonance.connect(bass);
      bass.connect(middle);
      middle.connect(treble);
      treble.connect(presence);
      presence.connect(volume);
      volume.connect(master);
      master.connect(drySend);
      drySend.connect(sum);
      master.connect(reverb);
      reverb.connect(wetSend);
      wetSend.connect(sum);

      const baseDrive = state.type === 'amp-clean' ? 0.14 : state.type === 'amp-crunch' ? 0.36 : 0.6;
      const gainScale = state.type === 'amp-clean' ? 2.5 : state.type === 'amp-crunch' ? 6 : 11;

      return assemble(
        context,
        state,
        {
          processorInput: preGain,
          processorOutput: sum,
          nodes: [
            preGain,
            shaper,
            resonance,
            bass,
            middle,
            treble,
            presence,
            volume,
            master,
            drySend,
            wetSend,
            reverb,
            sum,
          ],
          apply(name, value, smoothMs) {
            const numeric = Number(value);
            if (name === 'gain') {
              rampAudioParam(context, preGain.gain, 1 + numeric * gainScale, smoothMs);
              shaper.curve = makeSaturationCurve(baseDrive + numeric * (1 - baseDrive));
            } else if (name === 'volume') {
              rampAudioParam(context, volume.gain, dbToGain(numeric), smoothMs);
            } else if (name === 'bass') {
              rampAudioParam(context, bass.gain, numeric, smoothMs);
            } else if (name === 'middle') {
              rampAudioParam(context, middle.gain, numeric, smoothMs);
            } else if (name === 'treble') {
              rampAudioParam(context, treble.gain, numeric, smoothMs);
            } else if (name === 'presence') {
              rampAudioParam(context, presence.gain, numeric, smoothMs);
            } else if (name === 'resonance') {
              rampAudioParam(context, resonance.gain, numeric, smoothMs);
            } else if (name === 'master') {
              rampAudioParam(context, master.gain, dbToGain(numeric), smoothMs);
            } else if (name === 'reverb') {
              rampAudioParam(context, wetSend.gain, Math.min(1, Math.max(0, numeric)) * 0.5, smoothMs);
            }
            // 'model' es un parámetro de voicing/identidad visual: el resto de
            // parámetros ya se aplican al DSP al seleccionar el modelo.
          },
        },
        // El interruptor de encendido de un amplificador corta la señal por
        // completo (no es un bypass true-bypass): OFF = silencio.
        { passDryWhenBypassed: false },
      );
    }

    case 'cabinet': {
      if (!irLibrary) throw new Error('IR_LIBRARY_UNAVAILABLE');
      const convolver = context.createConvolver();
      const level = context.createGain();
      convolver.normalize = true;

      const initialIrId = String(state.params.irId ?? PARAM_SPECS.cabinet[0]?.default ?? '');
      convolver.buffer = await irLibrary.loadBuffer(initialIrId);
      convolver.connect(level);

      let disposed = false;
      let loadToken = 0;
      const loadIr = (irId: string): void => {
        const token = ++loadToken;
        void irLibrary
          .loadBuffer(irId)
          .then((buffer) => {
            if (!disposed && token === loadToken) convolver.buffer = buffer;
          })
          .catch(() => undefined);
      };

      return assemble(context, state, {
        processorInput: convolver,
        processorOutput: level,
        nodes: [convolver, level],
        apply(name, value, smoothMs) {
          if (name === 'level') {
            rampAudioParam(context, level.gain, dbToGain(Number(value)), smoothMs);
          } else if (name === 'irId') {
            loadIr(String(value));
          }
        },
        dispose() {
          disposed = true;
          loadToken += 1;
        },
      });
    }

    case 'chorus': {
      const input = context.createGain();
      const output = context.createGain();
      const dry = context.createGain();
      const wet = context.createGain();
      const delay = context.createDelay(0.05);
      const lfo = context.createOscillator();
      const lfoDepth = context.createGain();

      dry.gain.value = 0.65;
      wet.gain.value = 0.35;
      delay.delayTime.value = 0.018;
      lfoDepth.gain.value = 0.35 * 0.004;
      lfo.type = 'sine';
      lfo.connect(lfoDepth);
      lfoDepth.connect(delay.delayTime);

      input.connect(dry);
      dry.connect(output);
      input.connect(delay);
      delay.connect(wet);
      wet.connect(output);
      lfo.start();

      return assemble(context, state, {
        processorInput: input,
        processorOutput: output,
        nodes: [input, output, dry, wet, delay, lfo, lfoDepth],
        apply(name, value, smoothMs) {
          const numeric = Number(value);
          if (name === 'rate') rampAudioParam(context, lfo.frequency, numeric, smoothMs);
          if (name === 'depth') rampAudioParam(context, lfoDepth.gain, numeric * 0.004, smoothMs);
          if (name === 'mix') {
            rampAudioParam(context, wet.gain, numeric, smoothMs);
            rampAudioParam(context, dry.gain, 1 - numeric, smoothMs);
          }
        },
        dispose() {
          try {
            lfo.stop();
          } catch {
            // Ya detenido.
          }
        },
      });
    }

    case 'delay': {
      const input = context.createGain();
      const output = context.createGain();
      const dry = context.createGain();
      const wet = context.createGain();
      const delay = context.createDelay(1.5);
      const feedback = context.createGain();

      dry.gain.value = 1;
      wet.gain.value = 0;
      delay.delayTime.value = 0.35;
      feedback.gain.value = 0.35;

      input.connect(dry);
      dry.connect(output);
      input.connect(delay);
      delay.connect(wet);
      wet.connect(output);
      delay.connect(feedback);
      feedback.connect(delay);

      return assemble(context, state, {
        processorInput: input,
        processorOutput: output,
        nodes: [input, output, dry, wet, delay, feedback],
        apply(name, value, smoothMs) {
          const numeric = Number(value);
          if (name === 'time') {
            rampAudioParam(context, delay.delayTime, Math.min(1.5, Math.max(0.02, numeric / 1000)), smoothMs);
          } else if (name === 'feedback') {
            rampAudioParam(context, feedback.gain, Math.min(0.85, Math.max(0, numeric)), smoothMs);
          } else if (name === 'mix') {
            rampAudioParam(context, wet.gain, Math.min(1, Math.max(0, numeric)), smoothMs);
          }
        },
      });
    }

    case 'reverb': {
      await ensureWorklets(context);
      const node = new AudioWorkletNode(context, 'guitarverse-reverb');
      return assemble(context, state, {
        processorInput: node,
        processorOutput: node,
        nodes: [node],
        apply(name, value, smoothMs) {
          const param = node.parameters.get(name);
          if (param) rampAudioParam(context, param, Number(value), smoothMs);
        },
      });
    }

    default:
      throw new Error(`MODULE_NOT_AVAILABLE:${state.type}`);
  }
}
