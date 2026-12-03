// How Sub's own sliders are moved. The shared LabeledSlider has its own
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useParam } from '@samplerealm/modules/editor/hooks.ts';
import { fromProportion, nudged, toProportion } from '@samplerealm/modules/editor/params.ts';
import type { SubBackend } from './backend.ts';
import { valueText } from './oscMixText.ts';

const PIXELS_FOR_FULL_DRAG = 250;
// With Cmd or Ctrl held, a drag moves the value this much of its usual distance
const FINE_DRAG = 0.1;

type Modifiers = Pick<MouseEvent, 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;
export const dragScale = ({ metaKey, ctrlKey }: Modifiers) => (metaKey || ctrlKey ? FINE_DRAG : 1);
export const isResetClick = ({ altKey, ctrlKey, metaKey, shiftKey }: Modifiers) => altKey && !ctrlKey && !metaKey && !shiftKey;

// The mouse wheel moves this much of the travel for a notch, which is about this many pixels of scrolling
const WHEEL_PROPORTION = 0.15;
const WHEEL_NOTCH_PIXELS = 100;
const WHEEL_NOTCH_LINES = 3;
// Scrolling this long after the last is another gesture
const WHEEL_QUIET_MS = 250;

interface MoveListeners {
  onStart?: () => void;
  onEnd?: () => void;
}

// A trackpad sends many small scrolls: they add up until they're worth a step, and all of them are one gesture
export function useWheel(backend: SubBackend, { param, value, set }: ReturnType<typeof useParam>, { onStart, onEnd }: MoveListeners) {
  const element = useRef<HTMLDivElement>(null);
  const scroll = useRef<{ notches: number; reached?: number; timer?: number }>({ notches: 0 });

  const endWheel = () => {
    const { timer, reached } = scroll.current;
    window.clearTimeout(timer);
    scroll.current = { notches: 0 };
    if (reached === undefined) return;
    backend.endGesture(param.id);
    onEnd?.();
  };

  const onWheel = useRef<(e: WheelEvent) => void>(() => {});
  onWheel.current = (e) => {
    e.preventDefault();
    if (e.buttons !== 0) return;

    const scrolling = scroll.current;
    scrolling.notches -= e.deltaY / (e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? WHEEL_NOTCH_PIXELS : WHEEL_NOTCH_LINES);
    window.clearTimeout(scrolling.timer);
    scrolling.timer = window.setTimeout(endWheel, WHEEL_QUIET_MS);

    const from = scrolling.reached ?? value;
    const travel = scrolling.notches * WHEEL_PROPORTION;
    // A whole notch moves a step at least
    const next = Math.abs(scrolling.notches) >= 1 ? nudged(param, from, travel) : fromProportion(param, toProportion(param, from) + travel);

    if (next === from) {
      // Nothing adds up past an end, so scrolling back moves at once
      if (from === (scrolling.notches > 0 ? param.max : param.min)) scrolling.notches = 0;
      return;
    }

    if (scrolling.reached === undefined) {
      backend.beginGesture(param.id);
      onStart?.();
    }
    scrolling.reached = next;
    scrolling.notches = 0;
    set(next);
  };

  // React's own wheel listener is passive, so the page around the editor would scroll too
  useEffect(() => {
    const target = element.current;
    const listener = (e: WheelEvent) => onWheel.current(e);
    target?.addEventListener('wheel', listener, { passive: false });
    return () => target?.removeEventListener('wheel', listener);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(scroll.current.timer);
      if (scroll.current.reached !== undefined) backend.endGesture(param.id);
    },
    [backend, param.id]
  );

  return { element, endWheel };
}

interface SliderInput extends MoveListeners {
  // For a drag up and down
  pixelsForFullDrag?: number;
  // Or a horizontal track, as it is on screen: a press moves to the pointer, and a drag follows it
  track?: (element: HTMLElement) => { left: number; width: number };
}

// A drag, the mouse wheel, and a double-click or Alt+click back to the default
export function useSliderInput(backend: SubBackend, id: string, { onStart, onEnd, pixelsForFullDrag = PIXELS_FOR_FULL_DRAG, track }: SliderInput) {
  const state = useParam(backend, id);
  const { value, set, commit, param } = state;
  // Where the pointer last was, and the slider's position, which may be past an end
  const drag = useRef<{ x: number; y: number; proportion: number; pixels: number } | null>(null);
  const { element, endWheel } = useWheel(backend, state, { onStart, onEnd });

  const reset = () => {
    commit(param.defaultValue);
    onStart?.();
    onEnd?.();
  };

  const moveTo = (proportion: number) => {
    const next = fromProportion(param, proportion);
    if (next !== value) set(next);
  };

  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    backend.endGesture(id);
    onEnd?.();
  };

  const handlers = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      endWheel();
      if (isResetClick(e)) return reset();

      e.currentTarget.setPointerCapture(e.pointerId);
      const along = track?.(e.currentTarget);
      const proportion = along ? (e.clientX - along.left) / along.width : toProportion(param, value);
      drag.current = { x: e.clientX, y: e.clientY, proportion, pixels: along?.width ?? pixelsForFullDrag };
      backend.beginGesture(id);
      onStart?.();
      if (along) moveTo(proportion);
    },
    // Each move from the last, so holding or letting go of the fine key doesn't jump
    onPointerMove: (e: ReactPointerEvent) => {
      const last = drag.current;
      if (!last) return;
      const moved = track ? e.clientX - last.x : last.y - e.clientY;
      last.proportion += (moved * dragScale(e)) / last.pixels;
      last.x = e.clientX;
      last.y = e.clientY;
      moveTo(last.proportion);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onDoubleClick: reset,
  };

  const aria = {
    'aria-label': param.name,
    'aria-valuemin': param.min,
    'aria-valuemax': param.max,
    'aria-valuenow': value,
    'aria-valuetext': valueText(param, value),
  };

  return { value, param, isDragging: drag.current !== null, element, handlers, aria };
}
