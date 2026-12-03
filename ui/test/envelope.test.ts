import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnvelopeStage, type Live } from '../src/backend.ts';
import { curveThrough, middleOf, shapeProgress } from '../src/curves.ts';
import { draggedMiddle, envelopeShape, notePosition, type Envelope } from '../src/envelope.ts';

const WIDTH = 300;
const HEIGHT = 100;
const envelope: Envelope = { attack: 0.1, decay: 0.5, sustain: 0.6, release: 0.3, curves: [0.4, -0.5, 0.8] };
const shape = envelopeShape(envelope, WIDTH, HEIGHT);

const close = (actual: number, expected: number, within = 0.01) => assert.ok(Math.abs(actual - expected) < within, `${actual}, not ${expected}`);
const noteAt = (stage: Live['stage'], level: number, releasedFrom = envelope.sustain, on = shape) =>
  notePosition(on, { note: 33, level, beatPhase: 0, stage, strikes: 1, releasedFrom }, HEIGHT);

test('the note rides the drawn line through each stage', () => {
  const bends = [[EnvelopeStage.Attack, 0], [EnvelopeStage.Decay, 1], [EnvelopeStage.Release, 2]] as const;

  for (const [stage, handle] of bends) {
    const { x, y } = shape.handles[handle]!;
    close(noteAt(stage, 1 - y / HEIGHT)!.x, x);
  }

  close(noteAt(EnvelopeStage.Sustain, envelope.sustain)!.x, shape.stageLines[1]!);
  assert.equal(noteAt(EnvelopeStage.Idle, 0), null);
});

test('a note let go before its decay is done rides the release line, whatever level it started from', () => {
  for (const on of [shape, envelopeShape({ ...envelope, sustain: 0 }, WIDTH, HEIGHT)]) {
    const release = on.stages[3]!;
    for (const releasedFrom of [0.95, 0.2]) {
      for (const progress of [0, 0.1, 0.5, 0.9]) {
        const level = releasedFrom * (1 - shapeProgress(progress, envelope.curves[2]));
        const note = noteAt(EnvelopeStage.Release, level, releasedFrom, on)!;
        close(note.x, release.x + (release.endX - release.x) * progress);
        close(note.y, HEIGHT * (1 - release.from * (1 - shapeProgress(progress, envelope.curves[2]))));
      }
    }
  }
});

test('the note has a place where a stage is flat', () => {
  const flat = envelopeShape({ ...envelope, sustain: 1 }, WIDTH, HEIGHT);
  const note = noteAt(EnvelopeStage.Decay, 1, 1, flat)!;

  assert.ok(Number.isFinite(note.x) && note.y === 0);
});

test("a dragged dot's middle gives back the curve it's drawn with", () => {
  for (const curve of [-1, -0.4, 0, 0.3, 1]) close(curveThrough(middleOf(curve)), curve);
  assert.deepEqual([curveThrough(-0.2), curveThrough(0.5), curveThrough(1.2)], [-1, 0, 1]);
});

test('a dot follows the pointer, whichever way its stage goes', () => {
  const dragged = (index: number, dy: number) => {
    const curve = curveThrough(draggedMiddle(middleOf(envelope.curves[index]!), dy, shape.handles[index]!.stage, HEIGHT));
    const curves: [number, number, number] = [...envelope.curves];
    curves[index] = curve;
    return envelopeShape({ ...envelope, curves }, WIDTH, HEIGHT).handles[index]!.y - shape.handles[index]!.y;
  };

  close(dragged(0, 10), 10, 0.1);
  close(dragged(2, -10), -10, 0.1);
  // Decay is flatter than the least height for a drag, so it moves less, but the same way
  close(dragged(1, 10), (10 * 40) / 60, 0.1);
});
