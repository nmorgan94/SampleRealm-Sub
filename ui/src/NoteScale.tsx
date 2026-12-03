// The pitch heard, against a line for each semitone, with its name and hertz
import { useRef } from 'react';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { useLiveDrawing } from './LiveLayer.tsx';
import { frequencyOf, noteName } from './notes.ts';

const SEMITONE_HEIGHT = 9;
const SCALE_WIDTH = 20;
const TEXT_LEFT = 26;
const NATURALS = new Set([0, 2, 4, 5, 7, 9, 11]);
// The scale rests here until a note has played
const RESTING_NOTE = 33;

const lineWidth = (note: number) => (note % 12 === 0 ? 15 : NATURALS.has(note % 12) ? 9 : 5);

export function NoteScale({ bounds }: { bounds: Rect }) {
  const { width, height } = bounds;
  const element = useRef<HTMLDivElement>(null);
  const middle = height / 2;

  useLiveDrawing(element, (live) => {
    const hasPlayed = live.strikes > 0;
    const note = hasPlayed ? live.note : RESTING_NOTE;

    return {
      key: `${hasPlayed} ${note.toFixed(2)}`,
      area: { left: 0, top: 0, width, height },
      draw: (context) => {
        const styles = getComputedStyle(context.canvas);
        context.fillStyle = styles.getPropertyValue('--color-fg');

        const reach = Math.ceil(middle / SEMITONE_HEIGHT);
        for (let line = Math.max(0, Math.round(note) - reach); line <= Math.round(note) + reach; line++) {
          const fromMiddle = (note - line) * SEMITONE_HEIGHT;
          context.globalAlpha = 0.6 * Math.max(0, 1 - (fromMiddle / middle) ** 2);
          context.fillRect(0, middle + fromMiddle - 0.5, lineWidth(line), 1);
        }

        context.globalAlpha = 1;
        context.fillRect(0, middle - 0.5, SCALE_WIDTH, 1);
        if (!hasPlayed) return;

        const family = styles.getPropertyValue('--font-display');
        context.font = `700 15px ${family}`;
        context.fillText(noteName(note), TEXT_LEFT, middle + 3);
        context.fillStyle = styles.getPropertyValue('--color-dim');
        context.font = `400 10px ${family}`;
        context.fillText(`${frequencyOf(note).toFixed(1)} Hz`, TEXT_LEFT, middle + 18);
      },
    };
  });

  return <div ref={element} className="pointer-events-none absolute" style={bounds} aria-hidden />;
}
