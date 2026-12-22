import Account, { useAccount } from './Account';
import AmpStage from '../amp/AmpStage';
import ChainPanel from '../chain/ChainPanel';
import DevicePanel from '../devices/DevicePanel';
import ModulePanel from '../modules/ModulesPanel';
import PresetLibrary from '../presets/PresetLibrary';
import LooperPanel from '../tools/LooperPanel';
import MetronomePanel from '../tools/MetronomePanel';
import MidiPanel from '../tools/MidiPanel';
import RecorderPanel from '../tools/RecorderPanel';
import TunerPanel from '../tools/TunerPanel';
import Meter from '../ui/Meter';
import SafetyBanner from '../ui/SafetyBanner';
import { useStudioStore } from '../../stores/studioStore';

export default function StudioApp() {
  const user = useAccount();
  const session = useStudioStore((state) => state.session);
  const meters = useStudioStore((state) => state.meters);
  const error = useStudioStore((state) => state.error);
  const notices = useStudioStore((state) => state.notices);
  const clearError = useStudioStore((state) => state.clearError);
  const dismissNotice = useStudioStore((state) => state.dismissNotice);

  return (
    <main className="mx-auto max-w-7xl p-4 pb-16 sm:p-6 lg:p-10">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="gv-title">GUITARVERSE · Estudio</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Amplificación y pedalera</h1>
          <p className="mt-2 max-w-2xl text-sm text-gv-muted">
            Procesamiento 100 % local. La captura solo se activa cuando tú lo decides.
          </p>
        </div>
        <div className="gv-panel px-4 py-3 text-right">
          <p className="gv-title">Sesión</p>
          <p className="mt-1 text-sm font-semibold capitalize">{session.replace('-', ' ')}</p>
        </div>
      </header>

      <Account user={user} key={user?.id ?? "guest"} />
      <SafetyBanner monitoring={session === 'monitoring'} clipping={meters.clipping} />

      {error ? (
        <div role="alert" className="mt-4 rounded-lg border border-gv-red/50 bg-gv-red/10 p-4 text-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-semibold text-gv-red">Error: {error.code}</p>
              <p className="mt-1 text-gv-text">{error.message}</p>
            </div>
            <button
              type="button"
              className="rounded border border-gv-red/50 px-2 py-1 text-xs text-gv-red"
              onClick={clearError}
            >
              Cerrar
            </button>
          </div>
        </div>
      ) : null}

      {notices.length > 0 ? (
        <div className="mt-4 space-y-2" aria-live="polite">
          {notices.map((notice, index) => (
            <div
              key={`${notice.code}-${index}`}
              className={`flex items-start justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${
                notice.severity === 'warning'
                  ? 'border-gv-amber/40 bg-gv-amber/10'
                  : notice.severity === 'error'
                    ? 'border-gv-red/40 bg-gv-red/10'
                    : 'border-gv-line bg-gv-panel'
              }`}
            >
              <span className="text-gv-text">{notice.message}</span>
              <button
                type="button"
                className="text-xs text-gv-muted hover:text-gv-text"
                onClick={() => dismissNotice(index)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-6">
        <AmpStage />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
        <DevicePanel />
        <Meter frame={meters} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.4fr)]">
        <ChainPanel />
        <ModulePanel />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <TunerPanel />
        <MetronomePanel />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <LooperPanel />
        <RecorderPanel />
      </div>

      <div className="mt-6">
        <MidiPanel />
      </div>

      <div className="mt-6">
        {user !== undefined && <PresetLibrary key={user?.id ?? "guest"} online={!!user} />}
      </div>
    </main>
  );
}
