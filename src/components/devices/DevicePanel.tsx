import { useEffect, useState } from 'react';
import { useStudioStore } from '../../stores/studioStore';
import type { SessionState } from '../../types';

const SESSION_LABEL: Record<SessionState, string> = {
  disconnected: 'Desconectado',
  connected: 'Conectado',
  monitoring: 'Monitorizando',
  error: 'Error',
  'device-unavailable': 'Dispositivo no disponible',
};

function yesNo(value: boolean): string {
  return value ? 'sí' : 'no';
}

export default function DevicePanel() {
  const session = useStudioStore((state) => state.session);
  const reason = useStudioStore((state) => state.reason);
  const inputDevices = useStudioStore((state) => state.inputDevices);
  const outputDevices = useStudioStore((state) => state.outputDevices);
  const selection = useStudioStore((state) => state.selection);
  const capabilities = useStudioStore((state) => state.capabilities);
  const master = useStudioStore((state) => state.master);
  const latency = useStudioStore((state) => state.latency);
  const refreshDevices = useStudioStore((state) => state.refreshDevices);
  const authorize = useStudioStore((state) => state.authorize);
  const selectDevice = useStudioStore((state) => state.selectDevice);
  const startMonitoring = useStudioStore((state) => state.startMonitoring);
  const stopMonitoring = useStudioStore((state) => state.stopMonitoring);
  const setMaster = useStudioStore((state) => state.setMaster);
  const mute = useStudioStore((state) => state.mute);
  const disconnect = useStudioStore((state) => state.disconnect);
  const runLoopback = useStudioStore((state) => state.runLoopback);
  const midi = useStudioStore((state) => state.midi);
  const startMidiLearn = useStudioStore((state) => state.startMidiLearn);
  const cancelMidiLearn = useStudioStore((state) => state.cancelMidiLearn);

  const masterMapping = midi.mappings.find((mapping) => mapping.target.kind === 'master');
  const learningMaster = midi.learning?.target.kind === 'master';

  const [inputId, setInputId] = useState('');
  const [channelIndex, setChannelIndex] = useState(0);
  const [outputId, setOutputId] = useState('');

  useEffect(() => {
    void refreshDevices();
    const refresh = () => void refreshDevices();
    navigator.mediaDevices?.addEventListener('devicechange', refresh);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refresh);
  }, [refreshDevices]);

  useEffect(() => {
    if (selection.inputId) setInputId(selection.inputId);
  }, [selection.inputId]);

  useEffect(() => {
    if (inputId && !inputDevices.some((device) => device.id === inputId)) setInputId('');
  }, [inputDevices, inputId]);

  useEffect(() => {
    if (!outputDevices.some((device) => device.id === outputId)) {
      setOutputId(outputDevices[0]?.id ?? '');
    }
  }, [outputDevices, outputId]);

  const channelCount =
    capabilities && Number.isFinite(capabilities.channelCount)
      ? Math.max(1, Math.floor(capabilities.channelCount))
      : 1;
  const channels = Array.from({ length: channelCount }, (_, index) => index);

  const canAuthorize = session === 'disconnected' || session === 'error';
  const canMonitor = session === 'connected';
  const isMonitoring = session === 'monitoring';
  const canDisconnect = session !== 'disconnected';

  return (
    <section className="gv-panel p-5" aria-label="Dispositivos y sesión">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="gv-title">Dispositivos</p>
          <h2 className="mt-1 text-lg font-semibold">Captura y monitorización</h2>
        </div>
        <span
          role="status"
          aria-live="polite"
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            isMonitoring
              ? 'bg-gv-green/15 text-gv-green'
              : session === 'error' || session === 'device-unavailable'
                ? 'bg-gv-red/20 text-gv-red'
                : 'bg-gv-line text-gv-text'
          }`}
        >
          {SESSION_LABEL[session]}
        </span>
      </div>

      {reason ? <p className="mt-2 text-xs text-gv-muted">Motivo: {reason}</p> : null}
      <p className="mt-2 text-xs text-gv-muted">
        Si tu interfaz tiene monitorización directa activada, desactívala (o baja su mezcla) para
        escuchar solo la señal procesada por el navegador.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-gv-muted">Entrada</span>
          <select
            className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-gv-text"
            value={inputId}
            onChange={(event) => setInputId(event.target.value)}
          >
            <option value="">Entrada predeterminada del sistema</option>
            {inputDevices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          <span className="text-gv-muted">Canal de entrada</span>
          <select
            className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-gv-text"
            value={channelIndex}
            onChange={(event) => setChannelIndex(Number(event.target.value))}
          >
            {channels.map((channel) => (
              <option key={channel} value={channel}>
                Canal {channel + 1}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 text-sm">
        <label className="block">
          <span className="text-gv-muted">Salida</span>
          <select
            className="mt-1 w-full rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-gv-text disabled:opacity-50"
            value={outputId}
            disabled={!selection.sinkIdSupported || outputDevices.length === 0}
            onChange={(event) => setOutputId(event.target.value)}
          >
            <option value="">Salida del sistema</option>
            {outputDevices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.label}
              </option>
            ))}
          </select>
        </label>
        {!selection.sinkIdSupported ? (
          <p className="mt-1 text-xs text-gv-amber">
            Este navegador no permite elegir la salida; se usa la salida del sistema.
          </p>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-lg bg-gv-amber px-4 py-2 text-sm font-semibold text-gv-bg disabled:opacity-40"
          disabled={!canAuthorize}
          onClick={() => {
            void refreshDevices().then(() => {
              authorize({ inputId: inputId || undefined, channelIndex });
            });
          }}
        >
          Autorizar entrada
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-4 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!canMonitor}
          onClick={() => {
            selectDevice({ inputId: inputId || undefined, channelIndex, outputId: outputId || null });
            startMonitoring();
          }}
        >
          Activar monitorización
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-4 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!isMonitoring}
          onClick={stopMonitoring}
        >
          Detener monitorización
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-4 py-2 text-sm font-semibold"
          onClick={() => (master.muted ? setMaster({ muted: false }) : mute())}
        >
          {master.muted ? 'Restaurar audio' : 'Silenciar'}
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-red/50 px-4 py-2 text-sm font-semibold text-gv-red disabled:opacity-40"
          disabled={!canDisconnect}
          onClick={disconnect}
        >
          Desconectar y liberar
        </button>
        <button
          type="button"
          className="rounded-lg border border-gv-line px-4 py-2 text-sm font-semibold disabled:opacity-40"
          disabled={!isMonitoring}
          onClick={runLoopback}
        >
          Probar loopback
        </button>
      </div>

      <div className="mt-5 grid gap-3 border-t border-gv-line pt-4 text-xs sm:grid-cols-2">
        <div>
          <p className="gv-title">Capacidades reales</p>
          <p className="mt-1 text-gv-text">
            EC: {yesNo(capabilities?.echoCancellation ?? false)} · NR:{' '}
            {yesNo(capabilities?.noiseSuppression ?? false)} · AGC:{' '}
            {yesNo(capabilities?.autoGainControl ?? false)}
          </p>
          <p className="mt-1 text-gv-muted">
            {capabilities?.channelCount ?? 0} canal(es) · {capabilities?.sampleRate ?? 0} Hz
          </p>
        </div>
        <div>
          <p className="gv-title">Master</p>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-gv-muted">
            <span>
              Nivel maestro ·{' '}
              <span className="tabular-nums text-gv-text">{master.levelDb.toFixed(1)} dB</span>
            </span>
            <button
              type="button"
              className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wide disabled:opacity-30 ${
                learningMaster
                  ? 'border-gv-amber bg-gv-amber/15 text-gv-amber'
                  : 'border-gv-line text-gv-muted hover:text-gv-text'
              }`}
              disabled={!midi.enabled}
              title={
                midi.enabled
                  ? 'Aprender un control MIDI para el nivel maestro'
                  : 'Activa MIDI en el panel MIDI para asignar controles'
              }
              aria-label="Aprender MIDI para nivel maestro"
              onClick={() => {
                if (learningMaster) {
                  cancelMidiLearn();
                } else {
                  startMidiLearn({ kind: 'master' }, 'Nivel maestro');
                }
              }}
            >
              {learningMaster ? 'Esperando…' : masterMapping ? `CC ${masterMapping.cc}` : 'MIDI'}
            </button>
          </div>
          <input
            type="range"
            aria-label="Nivel maestro en decibelios"
            className="mt-1 w-full accent-gv-amber"
            min={-60}
            max={6}
            step={0.5}
            value={master.levelDb}
            onChange={(event) => setMaster({ levelDb: Number(event.target.value) })}
          />
          <p className="mt-1 text-gv-text">
            {master.muted ? 'silenciado' : 'activo'} · limitador{' '}
            {yesNo(master.limiterEnabled)}
          </p>
          <p className="mt-1 text-gv-muted">
            Latencia:{' '}
            {latency
              ? `${latency.ms} ms (aproximada, loopback)`
              : 'sin medir'}
          </p>
        </div>
      </div>
    </section>
  );
}
