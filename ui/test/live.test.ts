import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { liveState } from '../src/live.ts';

test('low power tells of every second change, and of the last', async () => {
  const live = liveState([], () => 2);
  const notes: number[] = [];
  live.onLive(({ note }) => notes.push(note));

  for (const note of [1, 2, 3, 4]) live.update([note, 1, 0, 1, 1]);
  assert.deepEqual(notes, [0, 1, 3]);

  await setTimeout(100);
  assert.deepEqual(notes, [0, 1, 3, 4]);
});
