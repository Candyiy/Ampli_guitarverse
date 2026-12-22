import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

export interface KnobProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  /** Texto opcional con la unidad real (dB, %, Hz) para title/aria-valuetext. */
  formatValueText?: (value: number) => string;
  /** Hueco opcional para el botón de aprendizaje MIDI. */
  midiSlot?: ReactNode;
}

interface DragState {
  pointerId: number;
  lastX: number;
  lastY: number;
  rawNorm: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function quantize(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw));
  const snapped = min + Math.round((clamped - min) / step) * step;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(6));
}

const TICKS = Array.from({ length: 11 }, (_, index) => index);
const SWEEP_DEG = 270;

function polar(radius: number, tick: number): { x: number; y: number } {
  const radians = ((-135 + (tick / 10) * SWEEP_DEG) * Math.PI) / 180;
  return { x: 40 + Math.sin(radians) * radius, y: 40 - Math.cos(radians) * radius };
}

/**
 * Perilla rotatoria esqueumórfica con arrastre vertical/horizontal, rueda,
 * teclado accesible (role="slider") y doble clic para volver al valor por defecto.
 */
export default function Knob({
  id,
  label,
  value,
  min,
  max,
  defaultValue,
  step,
  disabled = false,
  onChange,
  formatValueText,
  midiSlot,
}: KnobProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const safeValue = Number.isFinite(value) ? value : defaultValue;
  const span = max - min || 1;
  const norm = clamp01((safeValue - min) / span);
  const rotation = -135 + norm * SWEEP_DEG;
  const displayValue = (norm * 10).toFixed(1);
  const unitText = formatValueText ? formatValueText(safeValue) : undefined;

  const latest = useRef({ value: safeValue, min, max, step, disabled, onChange });
  latest.current = { value: safeValue, min, max, step, disabled, onChange };

  const emitNorm = useCallback((rawNorm: number) => {
    const current = latest.current;
    const next = quantize(
      current.min + clamp01(rawNorm) * (current.max - current.min),
      current.min,
      current.max,
      current.step,
    );
    if (next !== current.value) current.onChange(next);
  }, []);

  const emitAbsolute = useCallback((raw: number, unitStep?: number) => {
    const current = latest.current;
    const next = quantize(raw, current.min, current.max, unitStep ?? current.step);
    if (next !== current.value) current.onChange(next);
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent): void => {
      const current = latest.current;
      if (current.disabled) return;
      event.preventDefault();
      const direction = event.deltaY < 0 || event.deltaX < 0 ? 1 : -1;
      const unit = current.step * (event.shiftKey ? 0.2 : 1);
      const next = quantize(current.value + direction * unit, current.min, current.max, unit);
      if (next !== current.value) current.onChange(next);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    const node = event.currentTarget;
    node.focus({ preventScroll: true });
    try {
      node.setPointerCapture(event.pointerId);
    } catch {
      // Captura no disponible en algunos navegadores antiguos.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
      rawNorm: norm,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.lastX;
    const deltaY = drag.lastY - event.clientY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    const sensitivity = 150;
    const fine = event.shiftKey ? 0.25 : 1;
    drag.rawNorm = clamp01(drag.rawNorm + ((deltaY + deltaX * 0.35) / sensitivity) * fine);
    emitNorm(drag.rawNorm);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ya liberado.
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    const big = step * 10;
    const fineStep = step * 0.2;
    const arrowStep = event.shiftKey ? fineStep : step;
    let next: number | null = null;
    let nextStep = step;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        next = safeValue + arrowStep;
        nextStep = arrowStep;
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
        next = safeValue - arrowStep;
        nextStep = arrowStep;
        break;
      case 'PageUp':
        next = safeValue + big;
        break;
      case 'PageDown':
        next = safeValue - big;
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      default:
        return;
    }
    event.preventDefault();
    emitAbsolute(next, nextStep);
  };

  const hint = `Arrastra, usa la rueda o las flechas (Mayús para ajuste fino). Doble clic restablece.${unitText ? ` Valor: ${unitText}.` : ''}`;

  return (
    <div className={`gv-knob-cell ${disabled ? 'is-disabled' : ''}`}>
      <span className="gv-knob-label" id={`${id}-label`}>
        {label}
      </span>
      <div
        ref={rootRef}
        id={id}
        className="gv-knob"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={`${id}-label`}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={Number((norm * 10).toFixed(1))}
        aria-valuetext={`${displayValue} de 10${unitText ? ` (${unitText})` : ''}`}
        aria-disabled={disabled}
        title={hint}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => {
          if (!disabled) emitAbsolute(defaultValue);
        }}
      >
        <svg className="gv-knob__scale" viewBox="0 0 80 80" aria-hidden="true" focusable="false">
          <path
            className="gv-knob__arc"
            d={describeArc(40, 40, 24.5, -135, 135)}
          />
          {TICKS.map((tick) => {
            const inner = polar(26.5, tick);
            const outer = polar(tick % 5 === 0 ? 31 : 29.5, tick);
            const major = tick % 5 === 0;
            return (
              <line
                key={`tick-${tick}`}
                className={`gv-knob__tick ${major ? 'is-major' : ''}`}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
              />
            );
          })}
          {TICKS.filter((tick) => tick % 2 === 0).map((tick) => {
            const position = polar(36.5, tick);
            return (
              <text
                key={`num-${tick}`}
                className="gv-knob__numeral"
                x={position.x}
                y={position.y + 1.8}
                textAnchor="middle"
              >
                {tick}
              </text>
            );
          })}
          <path
            className="gv-knob__progress"
            d={describeArc(40, 40, 24.5, -135, -135 + norm * SWEEP_DEG)}
          />
        </svg>
        <div className="gv-knob__knurl" style={{ transform: `rotate(${rotation}deg)` }}>
          <div className="gv-knob__cap">
            <span className="gv-knob__pointer" />
          </div>
        </div>
      </div>
      <output className="gv-knob-value" htmlFor={id}>
        {displayValue}
      </output>
      {midiSlot ? <div className="gv-knob-midi">{midiSlot}</div> : null}
    </div>
  );
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  if (Math.abs(endDeg - startDeg) < 0.01) return '';
  const startRad = ((startDeg - 90) * Math.PI) / 180;
  const endRad = ((endDeg - 90) * Math.PI) / 180;
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg > startDeg ? 1 : 0;
  const startX = cx + Math.cos(startRad) * radius;
  const startY = cy + Math.sin(startRad) * radius;
  const endX = cx + Math.cos(endRad) * radius;
  const endY = cy + Math.sin(endRad) * radius;
  return `M ${startX.toFixed(2)} ${startY.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${endX.toFixed(2)} ${endY.toFixed(2)}`;
}
