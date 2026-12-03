import { useRef } from 'react';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { BAR_WIDTH, LevelMeter } from '@samplerealm/modules/editor/LevelMeter.tsx';
import type { SubBackend } from './backend.ts';
import { Knob } from './controls.tsx';
import { useLiveDrawing, type Drawing } from './LiveLayer.tsx';

const KNOB_SIZE = 32;
const KNOB_WIDTH = 60;
const NAME_HEIGHT = 14;
const GAP = 6;

export const MASTER_SECTION_WIDTH = KNOB_WIDTH + GAP + BAR_WIDTH;

function Meter({ backend, bounds }: { backend: SubBackend; bounds: Rect }) {
  const { width, height } = bounds;
  const place = useRef<HTMLDivElement>(null);
  const paints = useRef(0);
  const drawing = useRef<Drawing | null>(null);
  const refresh = useLiveDrawing(place, () => drawing.current);

  return (
    <div ref={place} className="absolute" style={bounds}>
      <LevelMeter
        backend={backend}
        x={0}
        y={0}
        width={width}
        height={height}
        channels={1}
        onPaint={(draw) => {
          drawing.current = { key: String(++paints.current), area: { left: 0, top: 0, width, height }, draw };
          refresh();
        }}
      />
    </div>
  );
}

export function MasterSection({ backend, bounds }: { backend: SubBackend; bounds: Rect }) {
  return (
    <>
      <Knob
        backend={backend}
        id="masterGain"
        name="Master"
        x={bounds.left + KNOB_WIDTH / 2}
        y={bounds.top + KNOB_SIZE / 2}
        size={KNOB_SIZE}
        width={KNOB_WIDTH}
        labelHeight={NAME_HEIGHT}
      />
      <Meter backend={backend} bounds={{ left: bounds.left + KNOB_WIDTH + GAP, top: bounds.top, width: BAR_WIDTH, height: bounds.height }} />
    </>
  );
}
