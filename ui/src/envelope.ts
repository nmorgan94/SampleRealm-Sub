// The envelope's drawing, and its dots
import { clamp01 } from '@samplerealm/modules/editor/params.ts';
import { EnvelopeStage, type Live } from './backend.ts';
import { progressOf, shapeProgress, timeToWidthFraction } from './curves.ts';

export interface Envelope {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  // Attack, decay and release
  curves: readonly [number, number, number];
}

export interface Position {
  x: number;
  y: number;
}

const SUSTAIN_WIDTH = 0.3;
// So the shortest stage still shows its bend
const LEAST_WIDTH = 0.06;
const STEPS_PER_STAGE = 64;

const stageWidth = (seconds: number) => LEAST_WIDTH + (1 - LEAST_WIDTH) * timeToWidthFraction(seconds);

export function envelopeShape({ attack, decay, sustain, release, curves }: Envelope, width: number, height: number) {
  const widths = [stageWidth(attack), stageWidth(decay), SUSTAIN_WIDTH, stageWidth(release)];
  const total = widths.reduce((sum, stage) => sum + stage, 0);
  const at = (stages: number) => (width * widths.slice(0, stages).reduce((sum, stage) => sum + stage, 0)) / total;
  const yOf = (level: number) => height * (1 - level);

  const stages = [
    { from: 0, to: 1, x: at(0), endX: at(1), curve: curves[0] },
    { from: 1, to: sustain, x: at(1), endX: at(2), curve: curves[1] },
    { from: sustain, to: sustain, x: at(2), endX: at(3), curve: 0 },
    { from: sustain, to: 0, x: at(3), endX: width, curve: curves[2] },
  ];

  const levelIn = ({ from, to, curve }: (typeof stages)[number], progress: number) => from + (to - from) * shapeProgress(progress, curve);

  const handleOf = (stage: (typeof stages)[number]) => ({ stage, x: (stage.x + stage.endX) / 2, y: yOf(levelIn(stage, 0.5)) });

  // What the envelope's level gives, drawn along it
  const path = (valueOf = (level: number) => level) =>
    stages
      .flatMap((stage) =>
        Array.from({ length: STEPS_PER_STAGE + 1 }, (_, i) => {
          const progress = i / STEPS_PER_STAGE;
          return `${(stage.x + (stage.endX - stage.x) * progress).toFixed(2)} ${yOf(valueOf(levelIn(stage, progress))).toFixed(2)}`;
        })
      )
      .map((point, i) => `${i === 0 ? 'M' : 'L'} ${point}`)
      .join(' ');

  return {
    stages,
    stageLines: [at(1), at(2), at(3)],
    handles: [handleOf(stages[0]!), handleOf(stages[1]!), handleOf(stages[3]!)],
    path,
  };
}

type EnvelopeShape = ReturnType<typeof envelopeShape>;

// Where the playing note is on the line. A release is drawn from Sustain, wherever the note was let go. Null for none
export function notePosition({ stages }: EnvelopeShape, { stage, level, releasedFrom }: Live, height: number): Position | null {
  const drawn = stage === EnvelopeStage.Idle ? undefined : stages[stage - 1];
  if (!drawn) return null;

  const from = stage === EnvelopeStage.Release ? releasedFrom : drawn.from;
  const moved = from === drawn.to ? 0 : clamp01((level - from) / (drawn.to - from));
  return {
    x: drawn.x + (drawn.endX - drawn.x) * progressOf(moved, drawn.curve),
    y: height * (1 - drawn.from - (drawn.to - drawn.from) * moved),
  };
}

// A stage this flat is dragged as if it were this tall
const LEAST_DRAG_HEIGHT = 60;

// Moved with the pointer, dy pixels down
export const draggedMiddle = (middle: number, dy: number, stage: { from: number; to: number }, height: number) => {
  const rise = (stage.from - stage.to) * height;
  return middle + dy / (Math.sign(rise || 1) * Math.max(LEAST_DRAG_HEIGHT, Math.abs(rise)));
};
