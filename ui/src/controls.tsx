import { memo, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useParam } from '@samplerealm/modules/editor/hooks.ts';
import { arcPath, LabeledSlider, pointAt, ROTARY_END, ROTARY_START, rotaryAngle, type RotaryProps } from '@samplerealm/modules/editor/LabeledSlider.tsx';
import { useSpring } from '@samplerealm/modules/editor/motion.ts';
import { formatValue, toProportion } from '@samplerealm/modules/editor/params.ts';
import type { SubBackend } from './backend.ts';
import { parseText, valueText } from './oscMixText.ts';
import { useSliderInput, useWheel } from './sliderInput.ts';

// Brushed steel, lit from above
export const STEEL = 'bg-linear-to-b from-[#3b3d42] via-[#1c1f25] to-[#0d0f13]';

const COLOURS: Record<string, string> = { osc1Fine: 'var(--color-osc1)', osc2Fine: 'var(--color-osc2)' };

const LARGE_KNOB = 50;

const LIGHTS = 24;
const LIGHT_GAP = 0.3;
const LIGHT_SPAN = (ROTARY_END - ROTARY_START) / LIGHTS;

const knobShape = (size: number) => {
  const centre = size / 2;
  const radius = centre - 4;
  const ring = radius * 0.16;
  return { centre, radius, ring, cap: radius - ring - radius * 0.14 };
};

const lightsPath = (size: number, count: number) => {
  const { centre, radius } = knobShape(size);
  return Array.from({ length: count }, (_, i) => {
    const start = ROTARY_START + LIGHT_SPAN * (i + LIGHT_GAP / 2);
    return arcPath(centre, centre, radius, start, start + LIGHT_SPAN * (1 - LIGHT_GAP));
  }).join(' ');
};

// Everything that stays still while the knob turns
const KnobBody = memo(function KnobBody({ size }: { size: number }) {
  const id = useId();
  const { centre, radius, ring, cap } = knobShape(size);
  const ridges = Array.from({ length: 32 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 32;
    const [x1, y1] = pointAt(centre, centre, cap * 0.86, angle);
    const [x2, y2] = pointAt(centre, centre, cap * 0.98, angle);
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }).join(' ');

  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b3d42" />
          <stop offset="1" stopColor="#0d0f13" />
        </linearGradient>
      </defs>
      <path d={lightsPath(size, LIGHTS)} stroke="var(--color-line)" strokeWidth={ring} fill="none" />
      <circle cx={centre} cy={centre} r={cap} fill={`url(#${id})`} stroke="var(--color-line)" strokeWidth={1.2} />
      <path d={ridges} stroke="var(--color-line)" strokeOpacity={0.6} />
      <ellipse cx={centre} cy={centre - cap * 0.55} rx={cap * 0.7} ry={cap * 0.35} fill="#fff" fillOpacity={0.04} />
    </>
  );
});

function LitKnob({ width, height, proportion, param }: RotaryProps) {
  const size = Math.min(width, height);
  const { centre, ring, cap } = knobShape(size);
  const angle = rotaryAngle(proportion);
  const lit = lightsPath(size, Math.round(proportion * LIGHTS));
  const colour = COLOURS[param.id] ?? 'var(--color-accent)';
  const [x1, y1] = pointAt(centre, centre, cap * 0.15, angle);
  const [x2, y2] = pointAt(centre, centre, cap * 0.82, angle);

  return (
    <svg className="overflow-visible" width={size} height={size} aria-hidden>
      <KnobBody size={size} />
      <path d={lit} stroke={colour} strokeOpacity={0.22} strokeWidth={ring + 5} fill="none" />
      <path d={lit} stroke={colour} strokeWidth={ring} fill="none" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-fg)" strokeWidth={size > LARGE_KNOB ? 2.2 : 1.8} />
      <circle cx={x2} cy={y2} r={size > LARGE_KNOB ? 2.6 : 2} fill={colour} />
    </svg>
  );
}

// 11 pixels
const NAME_HEIGHT = 14;
const NAME = 'text-[11px] leading-none whitespace-nowrap text-dim group-hover:text-fg';

interface KnobProps {
  backend: SubBackend;
  id: string;
  // Its centre
  x: number;
  y: number;
  size: number;
  width?: number;
  name?: string;
  labelHeight?: number;
}

export function Knob({ backend, id, x, y, size, width = 72, name = backend.param(id).name, labelHeight = 20 }: KnobProps) {
  return (
    <div className="group absolute" style={{ left: x - width / 2, top: y - size / 2 }}>
      <LabeledSlider
        backend={backend}
        id={id}
        label={name}
        width={width}
        height={size + labelHeight}
        nameHeight={NAME_HEIGHT}
        labelHeight={labelHeight}
        labelClassName={NAME}
        rotary={LitKnob}
        valueOnHover
      />
    </div>
  );
}

const SHOW_VALUE_MS = 600;

function useShowValue() {
  const [showing, setShowing] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const start = () => {
    window.clearTimeout(timer.current);
    setShowing(true);
  };

  const end = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShowing(false), SHOW_VALUE_MS);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { showing, start, end };
}

interface ControlProps {
  backend: SubBackend;
  id: string;
  width: number;
  onStart?: () => void;
  onEnd?: () => void;
}

interface LabeledControlProps {
  backend: SubBackend;
  id: string;
  // Its centre, and its top
  x: number;
  y: number;
  width: number;
  valueOnHover?: boolean;
  control: (props: ControlProps) => ReactNode;
}

// For a control that isn't a knob: its name shows the value while it moves, and a click on it types one, as LabeledSlider's does
export function LabeledControl({ backend, id, x, y, width, valueOnHover = false, control }: LabeledControlProps) {
  const { value, commit, param } = useParam(backend, id);
  const show = useShowValue();
  const [hovered, setHovered] = useState(false);
  // What the typing box opened with, while it's open
  const [openedWith, setOpenedWith] = useState<string | null>(null);
  const text = valueText(param, value);

  const commitText = (typed: string) => {
    setOpenedWith(null);
    // The value can be finer than its text
    if (typed === openedWith) return;
    const parsed = parseText(param, typed);
    if (parsed !== null) commit(parsed);
  };

  return (
    <div className="group absolute flex flex-col items-center" style={{ left: x - width / 2, top: y, width }}>
      <div onPointerEnter={() => setHovered(valueOnHover)} onPointerLeave={() => setHovered(false)}>
        {control({ backend, id, width, onStart: show.start, onEnd: show.end })}
      </div>
      {openedWith !== null ? (
        <input
          className="h-5 w-18 border border-line bg-widget text-center text-[11px] text-fg outline-none"
          autoFocus
          defaultValue={openedWith}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => commitText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setOpenedWith(null);
          }}
        />
      ) : (
        <div className={`flex h-5 cursor-text items-center ${NAME}`} onClick={() => setOpenedWith(text)}>
          {show.showing || hovered ? text : param.name}
        </div>
      )}
    </div>
  );
}

const CROSSFADER_HEIGHT = 26;
const CAP_WIDTH = 12;
const CROSSFADER_INDENT = 7;

// Each side is as bright as its oscillator is loud
export function Crossfader({ backend, id, width, onStart, onEnd }: ControlProps) {
  const trackWidth = width - CROSSFADER_INDENT * 2;
  const { value, param, isDragging, element, handlers, aria } = useSliderInput(backend, id, {
    track: (slider) => {
      const bounds = slider.getBoundingClientRect();
      // The demo scales the editor down to fit
      const scale = bounds.width / width;
      return { left: bounds.left + CROSSFADER_INDENT * scale, width: trackWidth * scale };
    },
    onStart,
    onEnd,
  });
  const drawnProportion = useSpring(toProportion(param, value), { immediate: isDragging });
  const position = CROSSFADER_INDENT + drawnProportion * trackWidth;
  const side = 'absolute top-1/2 h-[3px] -translate-y-1/2';

  return (
    <div ref={element} className="relative cursor-ew-resize touch-none" role="slider" {...aria} style={{ width, height: CROSSFADER_HEIGHT }} {...handlers}>
      <div className={`${side} bg-line`} style={{ left: CROSSFADER_INDENT, width: trackWidth }} />
      <div className={`${side} bg-osc1`} style={{ left: CROSSFADER_INDENT, width: position - CROSSFADER_INDENT, opacity: Math.min(1, 2 - 2 * drawnProportion) }} />
      <div className={`${side} bg-osc2`} style={{ left: position, width: width - CROSSFADER_INDENT - position, opacity: Math.min(1, 2 * drawnProportion) }} />
      <div className="absolute top-1/2 h-3 w-px -translate-1/2 bg-dim" style={{ left: width / 2 }} />
      <div className={`absolute inset-y-[1.5px] rounded-[2.5px] border border-white/20 ${STEEL}`} style={{ left: position - CAP_WIDTH / 2, width: CAP_WIDTH }}>
        <div className="absolute inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-accent" />
      </div>
    </div>
  );
}

const wholeValues = ({ min, max }: { min: number; max: number }) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

// Values side by side: every whole one, unless given. The mouse wheel steps through them
export function Segments({ backend, id, width, values, onStart, onEnd }: ControlProps & { values?: readonly number[] }) {
  const state = useParam(backend, id);
  const { element, endWheel } = useWheel(backend, state, { onStart, onEnd });

  return (
    <div ref={element} className="flex" style={{ width }} role="group" aria-label={state.param.name}>
      {(values ?? wholeValues(state.param)).map((value) => (
        <button
          key={value}
          type="button"
          className={`h-6 flex-1 cursor-pointer text-[11px] leading-none hover:text-fg ${value === state.value ? 'text-accent' : 'font-normal text-dim'}`}
          aria-pressed={value === state.value}
          onClick={() => {
            endWheel();
            state.commit(value);
          }}
        >
          {formatValue(state.param, value)}
        </button>
      ))}
    </div>
  );
}

const STEPPER_PIXELS_PER_STEP = 3;

export function Stepper({ backend, id, label }: { backend: SubBackend; id: string; label: string }) {
  const { min, max } = backend.param(id);
  const { value, element, handlers, aria } = useSliderInput(backend, id, { pixelsForFullDrag: (max - min) * STEPPER_PIXELS_PER_STEP });

  return (
    <div ref={element} className="flex size-full cursor-ns-resize touch-none items-center justify-around rounded-sm border border-line bg-well text-[11px] leading-none" role="spinbutton" {...aria} {...handlers}>
      <span className="text-dim">{label}</span>
      <span>{Math.round(value)}</span>
    </div>
  );
}
