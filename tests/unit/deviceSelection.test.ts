import { describe, expect, it, vi } from 'vitest';
import { selectOutputRoute, inputConstraints, routeInput, initialSelection, readCapabilities } from '../../src/audio/devices/deviceSelection';

describe('deviceSelection', () => {
  it('conserva el par estéreo y exige la entrada elegida', () => {
    expect(inputConstraints({ inputId: 'physical', channelIndex: 0 })).toMatchObject({
      deviceId: { exact: 'physical' },
      channelCount: { ideal: 2 },
    });
  });

  it.each([0, 1])('envía solo el canal %i al medidor y la cadena', (channel) => {
    const input = {} as GainNode;
    const splitter = { connect: (target: GainNode, index: number) => {
      expect(target).toBe(input);
      expect(index).toBe(channel);
    } };
    const source = {
      context: { createChannelSplitter: () => splitter },
      connect: (target: unknown) => expect(target).toBe(splitter),
    } as unknown as MediaStreamAudioSourceNode;
    expect.assertions(3);
    routeInput(source, input, channel);
  });

  it('lee capacidades efectivas del track, no valores ideales', () => {
    const track = {
      getSettings: () => ({
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 2,
        sampleRate: 48000,
      }),
      getConstraints: () => ({}),
    } as unknown as MediaStreamTrack;

    expect(readCapabilities(track, 44100)).toEqual({
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
      sampleRate: 48000,
    });
  });

  it('usa valores por defecto cuando el track no expone settings', () => {
    const track = {
      getSettings: () => ({}),
      getConstraints: () => ({}),
    } as unknown as MediaStreamTrack;

    expect(readCapabilities(track, 44100)).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: 44100,
    });
  });

  it('arranca sin selección y marca setSinkId como no disponible en node', () => {
    expect(initialSelection()).toMatchObject({
      inputId: null,
      channelIndex: null,
      outputId: null,
      sinkIdSupported: false,
    });
  });
});

describe('selectOutputRoute', () => {
  it('selecciona la interfaz sin pasar por el reproductor', async () => {
    const setSinkId = vi.fn();
    const context = { setSinkId } as unknown as AudioContext;
    const element = { setSinkId: vi.fn() } as unknown as HTMLMediaElement;
    expect(await selectOutputRoute(context, element, 'main')).toBe('direct');
    expect(setSinkId).toHaveBeenCalledWith('main');
    expect(element.setSinkId).not.toHaveBeenCalled();
  });

  it('conserva la ruta compatible si falla la selección directa', async () => {
    const context = { setSinkId: vi.fn().mockRejectedValue(new Error()) } as unknown as AudioContext;
    const element = { setSinkId: vi.fn() } as unknown as HTMLMediaElement;
    expect(await selectOutputRoute(context, element, 'main')).toBe('element');
    expect(element.setSinkId).toHaveBeenCalledWith('main');
  });

  it('restaura la salida predeterminada sin reproductor', async () => {
    const setSinkId = vi.fn();
    const context = { sinkId: 'main', setSinkId } as unknown as AudioContext;
    expect(await selectOutputRoute(context, null, 'default')).toBe('direct');
    expect(setSinkId).toHaveBeenCalledWith('');
  });
});
