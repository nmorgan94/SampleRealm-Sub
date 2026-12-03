import { useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useParam } from '@samplerealm/modules/editor/hooks.ts';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { snap } from '@samplerealm/modules/editor/params.ts';
import type { SubBackend } from './backend.ts';
import { curveThrough, driveEnvelopeModulation, middleOf } from './curves.ts';
import { draggedMiddle, envelopeShape, notePosition, type Position } from './envelope.ts';
import { useLiveDrawing } from './LiveLayer.tsx';
import { dragScale, isResetClick } from './sliderInput.ts';

const CURVES = ['envAttackCurve', 'envDecayCurve', 'envReleaseCurve'] as const;

const HIT_DISTANCE = 14;
const NOTE_RADIUS = 4;

function nearest(dots: readonly Position[], at: Position) {
  const distances = dots.map(({ x, y }) => Math.hypot(at.x - x, at.y - y));
  const closest = Math.min(...distances);
  return closest < HIT_DISTANCE ? distances.indexOf(closest) : null;
}

// The envelope, the drive it leaves dashed over it, and a dot on each stage that bends it. The playing note rides the line
export function EnvelopeEditor({ backend, bounds }: { backend: SubBackend; bounds: Rect }) {
  const { width, height } = bounds;
  const attack = useParam(backend, 'envAttack').value;
  const decay = useParam(backend, 'envDecay').value;
  const sustain = useParam(backend, 'envSustain').value;
  const release = useParam(backend, 'envRelease').value;
  const curves = [useParam(backend, CURVES[0]), useParam(backend, CURVES[1]), useParam(backend, CURVES[2])] as const;
  const drive = useParam(backend, 'saturationDrive').value;
  const driveEnv = useParam(backend, 'saturationDriveEnv').value;

  const display = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const drag = useRef({ y: 0, middle: 0 });

  const shape = envelopeShape({ attack, decay, sustain, release, curves: [curves[0].value, curves[1].value, curves[2].value] }, width, height);
  const line = shape.path();
  const active = dragged ?? hovered;

  useLiveDrawing(display, (live) => {
    const note = notePosition(shape, live, height);
    if (!note) return null;
    const { x, y } = note;
    const reach = NOTE_RADIUS + 1;
    return {
      key: `${x.toFixed(1)} ${y.toFixed(1)}`,
      area: { left: x - reach, top: y - reach, width: 2 * reach, height: 2 * reach },
      draw: (context) => {
        context.fillStyle = '#fff';
        context.beginPath();
        context.arc(x, y, NOTE_RADIUS, 0, 2 * Math.PI);
        context.fill();
      },
    };
  });

  // The demo scales the editor down to fit
  const positionOf = (e: ReactMouseEvent<HTMLElement>): Position => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = box.width / width;
    return { x: (e.clientX - box.left) / scale, y: (e.clientY - box.top) / scale };
  };

  const end = () => {
    if (dragged === null) return;
    backend.endGesture(CURVES[dragged]!);
    setDragged(null);
  };

  return (
    <div
      ref={display}
      className="absolute touch-none"
      style={{ ...bounds, cursor: active === null ? undefined : 'ns-resize' }}
      role="img"
      aria-label="Envelope"
      onPointerDown={(e) => {
        const at = positionOf(e);
        const index = nearest(shape.handles, at);
        if (e.button !== 0 || index === null) return;
        if (isResetClick(e)) return curves[index]!.commit(curves[index]!.param.defaultValue);

        backend.beginGesture(CURVES[index]!);
        drag.current = { y: at.y, middle: middleOf(curves[index]!.value) };
        setDragged(index);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const at = positionOf(e);
        if (dragged === null) return setHovered(nearest(shape.handles, at));

        const dy = (at.y - drag.current.y) * dragScale(e);
        const middle = draggedMiddle(drag.current.middle, dy, shape.handles[dragged]!.stage, height);
        drag.current = { y: at.y, middle };
        const { param, value, set } = curves[dragged]!;
        const next = snap(param, curveThrough(middle));
        if (next !== value) set(next);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={() => setHovered(null)}
      onDoubleClick={(e) => {
        const index = nearest(shape.handles, positionOf(e));
        if (index !== null) curves[index]!.commit(0);
      }}
    >
      <svg className="absolute inset-0 overflow-visible" width={width} height={height} aria-hidden>
        <path d={`M 0 ${height} H ${width} ${shape.stageLines.map((x) => `M ${x} 0 V ${height}`).join(' ')}`} stroke="var(--color-line)" strokeOpacity={0.7} />
        <path d={`${line} Z`} fill="var(--color-accent)" fillOpacity={0.11} />
        <path d={shape.path((level) => drive * driveEnvelopeModulation(level, driveEnv))} fill="none" stroke="var(--color-fg)" strokeOpacity={0.4} strokeDasharray="4 4" />
        <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth={1.6} strokeLinejoin="round" />
        {shape.handles.map(({ x, y }, i) => (
          <circle key={i} cx={x} cy={y} r={i === active ? 5 : 4} fill={i === active ? '#fff' : 'var(--color-widget)'} stroke={i === active ? '#fff' : 'var(--color-accent)'} strokeWidth={1.5} />
        ))}
      </svg>
    </div>
  );
}
