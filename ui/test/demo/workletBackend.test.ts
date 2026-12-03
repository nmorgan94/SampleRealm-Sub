import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EnginePort } from '@samplerealm/modules/demo/workletBackend.ts';
import { demoBackend } from '../../src/demo/demoBackend.ts';
import { info } from '../engine.ts';

test('a MIDI pitch wheel moves the on-screen wheel across its full range, as in the plugin', () => {
  const backend = demoBackend(info);
  const bends: number[] = [];
  backend.subscribe('pitchBend', (value) => bends.push(value));

  backend.midi([0xe0, 0x00, 0x00]);
  backend.midi([0xe3, 0x00, 0x40]);
  backend.midi([0xe0, 0x7f, 0x7f]);

  assert.deepEqual(bends, [-1, 0, 1]);
  assert.equal(backend.getValue('pitchBend'), 1);
});

test('other MIDI leaves the wheel alone', () => {
  const backend = demoBackend(info);
  let moved = false;
  backend.subscribe('pitchBend', () => (moved = true));

  backend.noteOn(45);
  backend.midi([0xb0, 1, 127]);

  assert.equal(moved, false);
});

test('the live values are passed on only when they change, and the last ones to a new listener', () => {
  const backend = demoBackend(info);
  const port: EnginePort = { postMessage: () => {}, onmessage: null };
  backend.attach(port);
  const levels: number[] = [];
  backend.onLive(({ level }) => levels.push(level));

  const post = (frame: number[]) => port.onmessage!(new MessageEvent('message', { data: { type: 'frame', frame: new Float32Array(frame) } }));
  post([33, 0.5, 1, 2, 1]);
  post([33, 0.5, 1, 2, 1]);
  post([33, 0.25, 1, 2, 1]);
  assert.deepEqual(levels, [0, 0.5, 0.25]);

  backend.onLive(({ level }) => levels.push(level));
  assert.deepEqual(levels, [0, 0.5, 0.25, 0.25]);
});
