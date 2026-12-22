import type { ModuleState } from '../../types';

export interface AudioGraph {
  context: AudioContext;
  input: GainNode;
  analyserInput: AnalyserNode;
  postChain: GainNode;
  postChainDirect: GainNode;
  master: GainNode;
  limiter: DynamicsCompressorNode;
  analyserOutput: AnalyserNode;
  mediaDestination: MediaStreamAudioDestinationNode;
  recordingDestination: MediaStreamAudioDestinationNode;
  outputElement: HTMLAudioElement | null;
  systemConnected: boolean;
  elementConnected: boolean;
  modules: ModuleState[];
}

function createAnalyser(context: AudioContext): AnalyserNode {
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.2;
  return analyser;
}

export function createGraph(context: AudioContext): AudioGraph {
  const input = context.createGain();
  const analyserInput = createAnalyser(context);
  analyserInput.fftSize = 4096;
  const postChain = context.createGain();
  const postChainDirect = context.createGain();
  const master = context.createGain();
  const limiter = context.createDynamicsCompressor();

  limiter.threshold.value = -6;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.1;

  const analyserOutput = createAnalyser(context);
  const mediaDestination = context.createMediaStreamDestination();
  const recordingDestination = context.createMediaStreamDestination();
  const outputElement = typeof Audio !== 'undefined' ? new Audio() : null;

  if (outputElement) {
    outputElement.autoplay = true;
    outputElement.srcObject = mediaDestination.stream;
  }

  master.gain.value = 0;
  postChainDirect.gain.value = 1;

  input.connect(analyserInput);
  // La cadena de efectos termina en postChain. El looper se inserta aquí;
  // postChainDirect garantiza un camino seco seguro si el worklet falla.
  postChain.connect(postChainDirect);
  postChainDirect.connect(master);
  master.connect(limiter);
  limiter.connect(analyserOutput);
  analyserOutput.connect(context.destination);
  analyserOutput.connect(recordingDestination);

  return {
    context,
    input,
    analyserInput,
    postChain,
    postChainDirect,
    master,
    limiter,
    analyserOutput,
    mediaDestination,
    recordingDestination,
    outputElement,
    systemConnected: true,
    elementConnected: false,
    modules: [],
  };
}

export function connectGraphOutput(graph: AudioGraph, useElementOutput: boolean): void {
  if (useElementOutput && graph.outputElement) {
    if (graph.systemConnected) {
      graph.analyserOutput.disconnect(graph.context.destination);
      graph.systemConnected = false;
    }
    if (!graph.elementConnected) {
      graph.analyserOutput.connect(graph.mediaDestination);
      graph.elementConnected = true;
    }
    void graph.outputElement.play().catch(() => undefined);
    return;
  }

  if (graph.elementConnected) {
    graph.analyserOutput.disconnect(graph.mediaDestination);
    graph.elementConnected = false;
  }
  if (!graph.systemConnected) {
    graph.analyserOutput.connect(graph.context.destination);
    graph.systemConnected = true;
  }
  graph.outputElement?.pause();
}

export function setGraphModules(graph: AudioGraph, modules: ModuleState[]): void {
  graph.modules = modules;
}

export function disposeGraph(graph: AudioGraph): void {
  try {
    graph.input.disconnect();
    graph.analyserInput.disconnect();
    graph.postChain.disconnect();
    graph.postChainDirect.disconnect();
    graph.master.disconnect();
    graph.limiter.disconnect();
    graph.analyserOutput.disconnect();
    graph.mediaDestination.disconnect();
    graph.recordingDestination.disconnect();
  } catch {
    // Los nodos ya desconectados son idempotentes.
  }

  if (graph.outputElement) {
    graph.outputElement.pause();
    graph.outputElement.srcObject = null;
  }
}
