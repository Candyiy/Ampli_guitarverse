import type { DeviceCapabilities, DeviceOption, DeviceSelection } from '../../types';

export function mediaDevices(): MediaDevices {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('MEDIA_DEVICES_UNAVAILABLE');
  }
  return navigator.mediaDevices;
}

export async function listAudioInputs(): Promise<DeviceOption[]> {
  const devices = await mediaDevices().enumerateDevices();
  return devices
    .filter((device) => device.kind === 'audioinput')
    .map((device, index) => ({
      id: device.deviceId,
      label: device.label || `Entrada ${index + 1}`,
    }));
}

export async function listAudioOutputs(): Promise<DeviceOption[]> {
  const devices = await mediaDevices().enumerateDevices();
  return devices
    .filter((device) => device.kind === 'audiooutput')
    .map((device, index) => ({
      id: device.deviceId,
      label: device.label || `Salida ${index + 1}`,
    }));
}

export function inputConstraints(options: {
  inputId?: string;
  channelIndex?: number | null;
}): MediaTrackConstraints {
  const audio: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  };

  if (options.inputId) {
    audio.deviceId = { exact: options.inputId };
  }
  if (options.channelIndex !== undefined && options.channelIndex !== null) {
    audio.channelCount = { ideal: Math.max(2, options.channelIndex + 1) };
  }

  return audio;
}

export async function requestInput(options: Parameters<typeof inputConstraints>[0]): Promise<MediaStream> {
  return mediaDevices().getUserMedia({ audio: inputConstraints(options), video: false });
}

export function routeInput(source: MediaStreamAudioSourceNode, input: GainNode, channel?: number | null) {
  if (channel == null) {
    source.connect(input);
    return null;
  }
  const splitter = source.context.createChannelSplitter(Math.max(2, channel + 1));
  source.connect(splitter);
  splitter.connect(input, channel);
  return splitter;
}

export function readCapabilities(track: MediaStreamTrack, contextSampleRate: number): DeviceCapabilities {
  const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
  const constraints = typeof track.getConstraints === 'function' ? track.getConstraints() : {};

  return {
    echoCancellation: Boolean(settings.echoCancellation ?? constraints.echoCancellation ?? false),
    noiseSuppression: Boolean(settings.noiseSuppression ?? constraints.noiseSuppression ?? false),
    autoGainControl: Boolean(settings.autoGainControl ?? constraints.autoGainControl ?? false),
    channelCount: Number(settings.channelCount ?? 1),
    sampleRate: Number(settings.sampleRate ?? contextSampleRate),
  };
}

export function sinkIdSupported(): boolean {
  return (
    (typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype) ||
    (typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype)
  );
}

// La salida directa evita el búfer de reproducción de HTMLAudioElement.
export async function selectOutputRoute(
  context: AudioContext,
  element: HTMLMediaElement | null,
  outputId: string | null,
): Promise<'direct' | 'element' | 'default'> {
  const audio = context as AudioContext & {
    sinkId?: string;
    setSinkId?: (id: string) => Promise<void>;
  };
  if (typeof audio.setSinkId === 'function') {
    const target = outputId === 'default' ? '' : outputId ?? '';
    try {
      if (audio.sinkId !== target) await audio.setSinkId(target);
      return 'direct';
    } catch {
      // Si falla la selección, intentar la ruta compatible.
    }
  }
  if (outputId && element && typeof element.setSinkId === 'function') {
    try {
      await element.setSinkId(outputId);
      return 'element';
    } catch {
      // Restablecer la salida del sistema antes de reanudar el audio.
    }
  }
  if (audio.sinkId && audio.setSinkId) await audio.setSinkId('');
  return !outputId || outputId === 'default' ? 'direct' : 'default';
}

export function initialSelection(): DeviceSelection {
  return {
    inputId: null,
    channelIndex: null,
    outputId: null,
    sinkIdSupported: sinkIdSupported(),
  };
}
