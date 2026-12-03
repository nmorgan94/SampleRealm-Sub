// What moves with the sound, but the pool, on one canvas over the editor: a canvas or a layer for each makes the page's
// update cost several times as much
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { areaInEditor } from '@samplerealm/modules/editor/editorRoot.ts';
import { usePixelRatio } from '@samplerealm/modules/editor/hooks.ts';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import type { Live, SubBackend } from './backend.ts';
import { EDITOR_HEIGHT, EDITOR_WIDTH } from './layout.ts';

export interface Drawing {
  // Drawn again when this changes
  key: string;
  // All it draws on. This and draw are from its element's top left corner
  area: Rect;
  draw: (context: CanvasRenderingContext2D) => void;
}

interface Item {
  element: RefObject<HTMLElement>;
  now: (live: Live) => Drawing | null;
  place?: Rect;
  drawn?: { key: string; area: Rect };
}

export function createLiveLayer(backend: SubBackend) {
  const items = new Set<Item>();
  let live: Live | undefined;
  let context: CanvasRenderingContext2D | null = null;

  const erase = ({ place, drawn }: Item) => {
    if (place && drawn) context?.clearRect(place.left + drawn.area.left, place.top + drawn.area.top, drawn.area.width, drawn.area.height);
  };

  const refresh = (item: Item) => {
    if (!context || !live || !item.element.current) return;
    const drawing = item.now(live);
    if (drawing?.key === item.drawn?.key) return;

    erase(item);
    item.drawn = undefined;
    if (!drawing) return;

    item.drawn = drawing;
    item.place ??= areaInEditor(item.element.current, context.canvas.parentElement!);
    context.save();
    context.translate(item.place.left, item.place.top);
    drawing.draw(context);
    context.restore();
  };

  const redrawAll = () => {
    items.forEach((item) => {
      erase(item);
      item.drawn = undefined;
      refresh(item);
    });
  };

  return {
    attach: (canvas: HTMLCanvasElement, pixelRatio: number) => {
      canvas.width = Math.round(EDITOR_WIDTH * pixelRatio);
      canvas.height = Math.round(EDITOR_HEIGHT * pixelRatio);
      context = canvas.getContext('2d');
      context?.scale(pixelRatio, pixelRatio);
      redrawAll();
      // Text drawn before its font arrived
      void document.fonts.ready.then(redrawAll);

      const stop = backend.onLive((next) => {
        live = next;
        items.forEach(refresh);
      });
      return () => {
        stop();
        context = null;
      };
    },
    add: (item: Item) => {
      items.add(item);
      return () => {
        erase(item);
        items.delete(item);
      };
    },
    refresh,
  };
}

type LiveLayer = ReturnType<typeof createLiveLayer>;

export const LiveLayerContext = createContext<LiveLayer | null>(null);

export function LiveLayerCanvas({ layer }: { layer: LiveLayer }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixelRatio = usePixelRatio();
  useEffect(() => layer.attach(canvas.current!, pixelRatio), [layer, pixelRatio]);

  return <canvas ref={canvas} className="pointer-events-none absolute top-0 left-0" style={{ width: EDITOR_WIDTH, height: EDITOR_HEIGHT }} aria-hidden />;
}

// Draws over an element, which stays where it is. Asked with each live state, and after the component is redrawn
export function useLiveDrawing(element: RefObject<HTMLElement>, now: Item['now']) {
  const layer = useContext(LiveLayerContext);
  const item = useRef<Item>({ element, now });
  item.current.now = now;

  useLayoutEffect(() => layer?.add(item.current), [layer]);
  useLayoutEffect(() => layer?.refresh(item.current));

  return () => layer?.refresh(item.current);
}
