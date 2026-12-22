import type { MeterFrame } from '../../types';

function toPercent(value: number): string {
  const safe = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return `${(safe * 100).toFixed(1)}%`;
}

interface BarProps {
  label: string;
  value: number;
  tone: 'green' | 'amber';
}

function Bar({ label, value, tone }: BarProps) {
  const color = tone === 'green' ? 'bg-gv-green' : 'bg-gv-amber';
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="uppercase tracking-widest text-gv-muted">{label}</span>
        <span className="tabular-nums text-gv-text">{toPercent(value)}</span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gv-line">
        <div className={`h-full rounded-full transition-[width] duration-75 ${color}`} style={{ width: toPercent(value) }} />
      </div>
    </div>
  );
}

export default function Meter({ frame }: { frame: MeterFrame }) {
  return (
    <section className="gv-panel p-5" aria-label="Medidores de nivel">
      <p className="gv-title">Medidores</p>
      <div className="mt-4 space-y-4">
        <Bar label="Entrada" value={frame.inputPeak} tone="green" />
        <Bar label="Salida" value={frame.outputPeak} tone="amber" />
      </div>
      <div className="mt-4 flex items-center justify-between text-xs">
        <span className="text-gv-muted">Protección de nivel</span>
        <span
          className={`rounded-full px-2 py-1 font-semibold ${
            frame.clipping ? 'bg-gv-red/20 text-gv-red' : 'bg-gv-green/15 text-gv-green'
          }`}
        >
          {frame.clipping ? 'CLIPPING' : 'ESTABLE'}
        </span>
      </div>
    </section>
  );
}
