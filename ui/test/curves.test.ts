import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driveEnvelopeModulation, progressOf, shapeProgress } from '../src/curves.ts';
import { engine as freshEngine } from './engine.ts';

// The wasm's own exports, for the maths it exports
const { engine } = freshEngine();

// The C++ uses floats
const close = (a: number, b: number) => Math.abs(a - b) < 1e-5;
const grid = Array.from({ length: 21 }, (_, i) => i / 20);
const tensions = [-1, -0.5, -0.001, -0.0004, 0, 0.3, 1];

test('the envelope drawing bends each stage exactly as the DSP does', () => {
  for (const progress of grid) {
    for (const tension of tensions) {
      const expected = engine.shapeProgress(progress, tension) as number;
      assert.ok(close(shapeProgress(progress, tension), expected), `progress ${progress}, tension ${tension}`);
    }
  }
});

test('a curve bends more all the way to its end, and eases into it', () => {
  const middle = (tension: number) => engine.shapeProgress(0.5, tension) as number;
  assert.ok(close(middle(0.5), 1 / (1 + Math.exp(-2.5))));
  assert.ok(middle(1) > 0.99 && middle(-1) < 0.01);

  // An exponential: as much of what's left goes in each step
  const left = (progress: number) => 1 - (engine.shapeProgress(progress, 1) as number);
  assert.ok(Math.abs(left(0.1) / left(0) - left(0.2) / left(0.1)) < 1e-3);
});

test('the progress is found again from where it is on the curve', () => {
  for (const progress of grid) {
    for (const tension of tensions) assert.ok(close(progressOf(shapeProgress(progress, tension), tension), progress), `progress ${progress}, tension ${tension}`);
  }
});

test('the drawn drive curve follows the envelope exactly as the DSP does', () => {
  for (const env of grid) {
    for (const amount of [-1, -0.4, 0, 0.6, 1]) {
      const expected = engine.driveEnvelopeModulation(env, amount) as number;
      assert.ok(close(driveEnvelopeModulation(env, amount), expected), `env ${env}, amount ${amount}`);
    }
  }
});
