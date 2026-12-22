interface Props {
  monitoring: boolean;
  clipping: boolean;
}

export default function SafetyBanner({ monitoring, clipping }: Props) {
  return (
    <section aria-label="Avisos de seguridad" className="grid gap-3 md:grid-cols-3">
      <div className="gv-panel p-4">
        <p className="gv-title">01 · Auriculares</p>
        <p className="mt-2 text-sm text-gv-text">
          Usa auriculares y mantén el volumen bajo antes de activar la monitorización.
        </p>
      </div>
      <div className="gv-panel p-4">
        <p className="gv-title">02 · Realimentación</p>
        <p className="mt-2 text-sm text-gv-text">
          La monitorización directa con parlantes puede producir acople. Si ocurre, silencia de inmediato.
        </p>
      </div>
      <div className="gv-panel p-4">
        <p className="gv-title">03 · Estado del motor</p>
        <p className="mt-2 text-sm text-gv-text">
          {clipping
            ? 'Se detectó nivel crítico: reduce la ganancia de entrada o del master.'
            : monitoring
              ? 'Monitorización activa: el mute y la desconexión están disponibles en todo momento.'
              : 'Sesión detenida: no se solicita captura automáticamente.'}
        </p>
      </div>
    </section>
  );
}
