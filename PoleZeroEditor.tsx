import { useMemo, useRef, useState } from 'react';
import { CirclePlus, MinusCircle, RefreshCw, X } from 'lucide-react';
import type { ComplexPoint } from '../types';

interface Props {
  poles: ComplexPoint[];
  zeros: ComplexPoint[];
  onChange: (poles: ComplexPoint[], zeros: ComplexPoint[]) => void;
  disabled?: boolean;
}

const WIDTH = 680;
const HEIGHT = 420;
const PADDING = 40;

function formatPoint(point: ComplexPoint): string {
  const sign = point.imag >= 0 ? '+' : '−';
  return `${point.real.toFixed(2)} ${sign} j${Math.abs(point.imag).toFixed(2)}`;
}

export function PoleZeroEditor({ poles, zeros, onChange, disabled }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ kind: 'pole' | 'zero'; index: number } | null>(null);
  const [span, setSpan] = useState(5);

  const scale = useMemo(() => ({
    x: (real: number) => PADDING + ((real + span) / (2 * span)) * (WIDTH - 2 * PADDING),
    y: (imag: number) => HEIGHT - PADDING - ((imag + span) / (2 * span)) * (HEIGHT - 2 * PADDING),
    real: (x: number) => ((x - PADDING) / (WIDTH - 2 * PADDING)) * (2 * span) - span,
    imag: (y: number) => ((HEIGHT - PADDING - y) / (HEIGHT - 2 * PADDING)) * (2 * span) - span,
  }), [span]);

  const updateDrag = (clientX: number, clientY: number) => {
    if (!drag || disabled || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * WIDTH;
    const y = ((clientY - rect.top) / rect.height) * HEIGHT;
    const point = {
      real: Number(Math.max(-span, Math.min(span, scale.real(x))).toFixed(3)),
      imag: Number(Math.max(-span, Math.min(span, scale.imag(y))).toFixed(3)),
    };
    if (drag.kind === 'pole') {
      const next = [...poles];
      next[drag.index] = point;
      onChange(next, zeros);
    } else {
      const next = [...zeros];
      next[drag.index] = point;
      onChange(poles, next);
    }
  };

  const addConjugatePair = (kind: 'pole' | 'zero') => {
    const pair = [{ real: -1, imag: 1 }, { real: -1, imag: -1 }];
    if (kind === 'pole') onChange([...poles, ...pair], zeros);
    else onChange(poles, [...zeros, ...pair]);
  };

  const remove = (kind: 'pole' | 'zero', index: number) => {
    if (kind === 'pole') onChange(poles.filter((_, current) => current !== index), zeros);
    else onChange(poles, zeros.filter((_, current) => current !== index));
  };

  const grid = Array.from({ length: 11 }, (_, index) => -span + (index * 2 * span) / 10);

  return (
    <div className="zpk-editor">
      <div className="zpk-toolbar">
        <div>
          <strong>Interactive pole-zero canvas</strong>
          <span>Drag markers. Complex roots should be added as conjugate pairs.</span>
        </div>
        <div className="toolbar-actions">
          <button className="tiny-button" onClick={() => addConjugatePair('pole')} disabled={disabled}><X size={14} /> Pole pair</button>
          <button className="tiny-button" onClick={() => addConjugatePair('zero')} disabled={disabled}><CirclePlus size={14} /> Zero pair</button>
          <button className="icon-button" title="Reset view" onClick={() => setSpan(5)}><RefreshCw size={15} /></button>
        </div>
      </div>

      <svg
        ref={svgRef}
        className="zpk-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        onPointerMove={(event) => updateDrag(event.clientX, event.clientY)}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        <rect width={WIDTH} height={HEIGHT} rx="18" className="zpk-bg" />
        {grid.map((coordinate) => (
          <g key={coordinate}>
            <line x1={scale.x(coordinate)} y1={PADDING} x2={scale.x(coordinate)} y2={HEIGHT - PADDING} className="zpk-grid" />
            <line x1={PADDING} y1={scale.y(coordinate)} x2={WIDTH - PADDING} y2={scale.y(coordinate)} className="zpk-grid" />
          </g>
        ))}
        <line x1={PADDING} y1={scale.y(0)} x2={WIDTH - PADDING} y2={scale.y(0)} className="zpk-axis" />
        <line x1={scale.x(0)} y1={PADDING} x2={scale.x(0)} y2={HEIGHT - PADDING} className="zpk-axis" />
        {poles.map((pole, index) => (
          <g
            key={`pole-${index}`}
            transform={`translate(${scale.x(pole.real)} ${scale.y(pole.imag)})`}
            className="zpk-marker pole-marker"
            onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDrag({ kind: 'pole', index }); }}
          >
            <line x1="-8" y1="-8" x2="8" y2="8" />
            <line x1="-8" y1="8" x2="8" y2="-8" />
          </g>
        ))}
        {zeros.map((zero, index) => (
          <circle
            key={`zero-${index}`}
            cx={scale.x(zero.real)}
            cy={scale.y(zero.imag)}
            r="8"
            className="zpk-marker zero-marker"
            onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDrag({ kind: 'zero', index }); }}
          />
        ))}
        <text x={WIDTH - 54} y={scale.y(0) - 9} className="zpk-label">Re</text>
        <text x={scale.x(0) + 10} y={55} className="zpk-label">Im</text>
      </svg>

      <div className="root-lists">
        <div>
          <h4>Poles</h4>
          {poles.length === 0 && <span className="muted">No finite poles</span>}
          {poles.map((point, index) => (
            <button key={index} className="root-chip" onClick={() => remove('pole', index)} disabled={disabled}>
              <X size={13} /> {formatPoint(point)} <MinusCircle size={13} />
            </button>
          ))}
        </div>
        <div>
          <h4>Zeros</h4>
          {zeros.length === 0 && <span className="muted">No finite zeros</span>}
          {zeros.map((point, index) => (
            <button key={index} className="root-chip zero-chip" onClick={() => remove('zero', index)} disabled={disabled}>
              <CirclePlus size={13} /> {formatPoint(point)} <MinusCircle size={13} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
