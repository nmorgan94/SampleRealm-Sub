import { useEffect, useRef, useState } from 'react';
import type { SubBackend } from './backend.ts';
import { STEEL, Stepper } from './controls.tsx';

const BEND = 'pitchBend';
const RANGE = 'pitchBendRange';

const SPRING_HZ = 60;
const SPRING_DECAY_PER_TICK = 0.45;
const SPRING_SETTLE = 0.001;

const TRACK_WIDTH = 22;
const THUMB_HEIGHT = 14;
const STEPPER_WIDTH = 92;
const STEPPER_HEIGHT = 21;
const STEPPER_GAP = 7;

// From the middle of the wheel
const GROOVES = [-30, -20, -10, 0, 10, 20, 30];

// x is its centre, and y its top
export function PitchWheel({ backend, x, y, wheelHeight }: { backend: SubBackend; x: number; y: number; wheelHeight: number }) {
  const [bend, setBend] = useState(() => backend.getValue(BEND));
  const drag = useRef<{ y: number; bend: number } | null>(null);
  const spring = useRef<number | undefined>(undefined);
  const bendRef = useRef(bend);

  // Inside the border
  const travel = (wheelHeight - THUMB_HEIGHT) / 2 - 2;
  const busy = () => drag.current !== null || spring.current !== undefined;

  const send = (value: number) => {
    bendRef.current = value;
    setBend(value);
    backend.setValue(BEND, value);
  };

  // Ignored while held or springing back
  useEffect(() => backend.subscribe(BEND, (value) => !busy() && setBend((bendRef.current = value))), [backend]);

  // Otherwise closing mid-drag leaves the bend off-centre
  useEffect(
    () => () => {
      if (!busy()) return;
      window.clearInterval(spring.current);
      backend.setValue(BEND, 0);
      backend.endGesture(BEND);
    },
    [backend]
  );

  const springBack = () => {
    spring.current = window.setInterval(() => {
      let next = bendRef.current * SPRING_DECAY_PER_TICK;
      const settled = Math.abs(next) < SPRING_SETTLE;
      if (settled) next = 0;
      send(next);

      if (settled) {
        window.clearInterval(spring.current);
        spring.current = undefined;
        backend.endGesture(BEND);
      }
    }, 1000 / SPRING_HZ);
  };

  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    springBack();
  };

  const thumbY = wheelHeight / 2 - bend * travel - THUMB_HEIGHT / 2;

  return (
    <div className="absolute flex flex-col items-center" style={{ left: x - STEPPER_WIDTH / 2, top: y, width: STEPPER_WIDTH }}>
      <div
        className="relative cursor-ns-resize touch-none rounded-[5px] border border-line bg-well"
        style={{ width: TRACK_WIDTH, height: wheelHeight }}
        role="slider"
        aria-label="Pitch Bend"
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={bend}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          // Continues the open gesture
          const wasSpringing = spring.current !== undefined;
          window.clearInterval(spring.current);
          spring.current = undefined;
          drag.current = { y: e.clientY, bend: bendRef.current };
          if (!wasSpringing) backend.beginGesture(BEND);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const draggedUp = drag.current.y - e.clientY;
          send(Math.min(1, Math.max(-1, drag.current.bend + draggedUp / travel)));
        }}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {GROOVES.map((fromMiddle) => (
          <div key={fromMiddle} className="absolute inset-x-[3px] h-px bg-white/6" style={{ top: wheelHeight / 2 - 1 + fromMiddle }} />
        ))}
        <div className={`absolute inset-x-[1.5px] rounded-[3px] ${STEEL}`} style={{ top: thumbY - 1, height: THUMB_HEIGHT }}>
          <div className="absolute inset-x-0.5 top-1/2 h-0.5 -translate-y-1/2 bg-accent" />
        </div>
      </div>
      <div style={{ width: STEPPER_WIDTH, height: STEPPER_HEIGHT, marginTop: STEPPER_GAP }}>
        <Stepper backend={backend} id={RANGE} label="Range" />
      </div>
      <div className="mt-2 text-[11px] leading-none text-dim">Pitch</div>
    </div>
  );
}
