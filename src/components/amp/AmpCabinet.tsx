import type { CSSProperties } from 'react';
import {
  CABINET_SPEAKERS,
  type CabinetSize,
} from '../../audio/effects/ampModels';
import { useStudioStore } from '../../stores/studioStore';

interface SpeakerBaffleProps {
  size: CabinetSize;
  /** El amplificador está encendido y el gabinete procesa señal. */
  powered: boolean;
  /** Animación opcional de conos ligada a la amplitud de salida. */
  animate: boolean;
  tweeter?: boolean;
  className?: string;
}

/**
 * Rejilla con altavoces visibles. La vibración de los conos se deriva del
 * medidor de salida (cada 60 ms) con una transformación CSS muy ligera.
 */
export function SpeakerBaffle({
  size,
  powered,
  animate,
  tweeter = false,
  className = '',
}: SpeakerBaffleProps) {
  const active = powered && animate;
  const peak = useStudioStore((state) => (active ? state.meters.outputPeak : 0));
  const pulse = active ? 1 + Math.min(0.026, Math.max(0, peak) * 0.045) : 1;
  const cones = Array.from({ length: CABINET_SPEAKERS[size] }, (_, index) => index);
  const style = { '--cone-pulse': pulse.toFixed(4) } as CSSProperties;

  return (
    <div
      className={`gv-baffle gv-baffle--${size} ${tweeter ? 'has-tweeter' : ''} ${className}`}
      style={style}
    >
      {cones.map((index) => (
        <div className="gv-cone" key={index} aria-hidden="true">
          <div className="gv-cone__surround">
            <div className="gv-cone__cone">
              <div className="gv-cone__dustcap" />
            </div>
          </div>
        </div>
      ))}
      {tweeter ? (
        <div className="gv-cone gv-cone--tweeter" aria-hidden="true">
          <div className="gv-cone__surround">
            <div className="gv-cone__cone">
              <div className="gv-cone__dustcap" />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface AmpCabinetProps {
  size: CabinetSize;
  powered: boolean;
  animate: boolean;
  /** Sin módulo de gabinete IR en la cadena el altavoz es solo visual. */
  decorative?: boolean;
  tweeter?: boolean;
  className?: string;
}

export default function AmpCabinet({
  size,
  powered,
  animate,
  decorative = false,
  tweeter = false,
  className = '',
}: AmpCabinetProps) {
  return (
    <div className={`gv-cab gv-cab--${size} ${className}`}>
      <div className="gv-cab__handle" aria-hidden="true">
        <span className="gv-cab__handle-strap" />
      </div>
      <div className="gv-cab__shell">
        <CornerProtectors />
        <Screws />
        <div className="gv-cab__cloth">
          <SpeakerBaffle
            size={size}
            powered={powered}
            animate={animate}
            tweeter={tweeter}
            className="gv-cab__baffle"
          />
          <div className="gv-cab__logo" aria-hidden="true">
            GUITARVERSE
          </div>
        </div>
        <div className="gv-cab__plate" aria-hidden="true">
          <span>GUITARVERSE</span>
          <span>{size.toUpperCase()} · 8 Ω · 120 W</span>
        </div>
      </div>
      {decorative ? <span className="gv-cab__badge">Altavoz visual · sin IR</span> : null}
    </div>
  );
}

export function CornerProtectors() {
  return (
    <span className="gv-corners" aria-hidden="true">
      <i className="gv-corner gv-corner--tl" />
      <i className="gv-corner gv-corner--tr" />
      <i className="gv-corner gv-corner--bl" />
      <i className="gv-corner gv-corner--br" />
    </span>
  );
}

export function Screws() {
  return (
    <span className="gv-screws" aria-hidden="true">
      <i className="gv-screw gv-screw--tl" />
      <i className="gv-screw gv-screw--tr" />
      <i className="gv-screw gv-screw--bl" />
      <i className="gv-screw gv-screw--br" />
    </span>
  );
}
