import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EnvelopeStage, type Live } from '../src/backend.ts';
import { formSecondsOf, OSC_1_AT, PIECES, poolUniforms, SETTLED_WATER, waterAfter, waterNow, type Settings, type Sound } from '../src/pool/scene.ts';

const A1 = 33;
const settings = (changed: Partial<Settings> = {}): Settings => ({
  osc1Fine: 0, osc2Fine: 10, oscMix: 0.5, saturationDrive: 0.2, saturationDriveEnv: 0, ...changed,
});

const live = (changed: Partial<Live> = {}): Live => ({ note: A1, level: 1, beatPhase: 0, stage: EnvelopeStage.Sustain, strikes: 1, releasedFrom: 1, ...changed });
const ATTACK = 0.005;
const settled = waterNow(SETTLED_WATER, live(), 0);
const sound = (changed: Partial<Sound> = {}): Sound => ({ note: A1, level: 1, beatPhase: 0, water: settled, seconds: 0, ...changed });

test('the lights are as loud as their oscillators, and glow only with the envelope', () => {
  const at = (oscMix: number, level = 1) => poolUniforms(sound({ level }), settings({ oscMix }));

  assert.deepEqual([at(0).osc1, at(0).osc2], [1, 0]);
  assert.deepEqual([at(0.5).osc1, at(0.5).osc2], [1, 1]);
  assert.deepEqual([at(1).osc1, at(1).osc2], [0, 1]);
  assert.equal(at(0.5, 0).glow, 0);
});

test('a light too fast to follow is a steady glow', () => {
  const blur = (note: number, osc2Fine: number) => poolUniforms(sound({ note }), settings({ osc2Fine })).blur;

  assert.equal(blur(A1, 50), 0);
  assert.equal(blur(69, 50), 1);
});

const risesAt = (changed: Partial<Sound> = {}, changedSettings: Partial<Settings> = {}) =>
  poolUniforms(sound(changed), settings(changedSettings)).rises;
const spread = (rises: number[]) => Math.max(...rises) - Math.min(...rises);
const mean = (rises: number[]) => rises.reduce((sum, rise) => sum + rise, 0) / rises.length;

test('the pieces rest level in silence, and rise with the note', () => {
  const struck = { ...settled, sweep: 0, splash: 1 };
  for (const rise of risesAt({ level: 0, beatPhase: 2, seconds: 3, water: struck })) assert.ok(Math.abs(rise) < 1e-9);
  assert.ok(mean(risesAt({ level: 0.5 })) > 0);
  assert.ok(mean(risesAt()) > mean(risesAt({ level: 0.5 })));
});

// More than the pieces' own drift, which is always there
const UNEVEN = 0.05;

test('the pieces are level with the oscillators in phase, or one alone', () => {
  for (const oscMix of [0.2, 0.5, 0.8]) assert.ok(spread(risesAt({ beatPhase: 0 }, { oscMix })) < UNEVEN);
  for (const oscMix of [0, 1]) {
    assert.deepEqual(risesAt({ beatPhase: Math.PI }, { oscMix }), risesAt({ beatPhase: 0 }, { oscMix }));
    assert.ok(spread(risesAt({ beatPhase: Math.PI }, { oscMix })) < UNEVEN);
  }
  assert.ok(spread(risesAt({ beatPhase: Math.PI })) > 2 * UNEVEN);
});

test("as they pull apart, the highest piece is under Osc 2's light", () => {
  for (let beatPhase = 1.6; beatPhase < 2 * Math.PI - 1.6; beatPhase += 0.4) {
    const rises = risesAt({ beatPhase });
    const turn = ((rises.indexOf(Math.max(...rises)) + 0.5) / PIECES) * 2 * Math.PI;
    // As the shaders' lobe: the light is at (sin, -cos) of its angle
    const lightAt = OSC_1_AT + beatPhase;
    const towardsLight = Math.cos(turn) * Math.sin(lightAt) - Math.sin(turn) * Math.cos(lightAt);
    assert.ok(towardsLight > Math.cos((2 * Math.PI) / PIECES), `${beatPhase}: ${towardsLight}`);
  }
});

test('beating too fast to follow lifts every side alike', () => {
  const fast = (beatPhase: number) => risesAt({ note: 69, beatPhase }, { osc2Fine: 50 });
  assert.deepEqual(fast(Math.PI), fast(0));
  assert.ok(spread(fast(Math.PI)) < UNEVEN);
});

test('a strike knocks every piece down, and they come back up', () => {
  const after = (sweep: number) => risesAt({ water: { ...settled, sweep, splash: 1 } });
  const [struck, later, rested] = [after(0), after(0.5), risesAt()];
  for (let piece = 0; piece < PIECES; piece++) assert.ok(struck[piece]! < later[piece]! && later[piece]! < rested[piece]!);
});

const struckAfter = (before: Live) => waterAfter(SETTLED_WATER, before, live({ strikes: before.strikes + 1 }), ATTACK, 0);

test('a pattern takes the same number of waves to stand, after the attack', () => {
  const halfStandsAt = (note: number, attack: number) => {
    const water = waterAfter(SETTLED_WATER, live({ level: 0 }), live({ note, strikes: 2 }), attack, 10);
    return waterNow(water, live(), 10 + formSecondsOf(note, attack) / 2).formed;
  };

  assert.ok(Math.abs(formSecondsOf(A1, 0) - 8 / 55) < 1e-9);
  assert.ok(Math.abs(formSecondsOf(A1 + 12, 0) - 4 / 55) < 1e-9);
  assert.ok(Math.abs(formSecondsOf(A1, 2) - formSecondsOf(A1, 0) - 2) < 1e-9);
  assert.ok(Math.abs(halfStandsAt(A1, 0.5) - 0.5) < 1e-9);
});

test('a note after silence starts from still water, and one while the last rings keeps its pattern', () => {
  const afterSilence = waterNow(struckAfter(live({ level: 0 })), live(), 0);
  assert.deepEqual([afterSilence.formed, afterSilence.splash], [0, 1]);

  const whileRinging = waterNow(struckAfter(live({ level: 0.6 })), live(), 0);
  assert.equal(whileRinging.formed, 1);
  assert.ok(whileRinging.splash < 1);

  const nearlyGone = waterNow(struckAfter(live({ level: 0.1 })), live(), 0).formed;
  assert.ok(nearlyGone > 0 && nearlyGone < 0.5);
});

test('only a strike moves the water: not a note played over another', () => {
  assert.equal(waterAfter(SETTLED_WATER, live(), live({ note: A1 + 7 }), ATTACK, 5), SETTLED_WATER);
});

test('a release breaks the pattern up as the note dies, from the level it was let go at', () => {
  const held = live({ level: 0.8 });
  const at = (level: number) => live({ stage: EnvelopeStage.Release, level, releasedFrom: held.level });
  const whenAt = (level: number) => waterNow(SETTLED_WATER, at(level), 5.1);

  assert.deepEqual([waterNow(SETTLED_WATER, held, 5).broken, waterNow(SETTLED_WATER, held, 5).leaving], [0, 0]);
  assert.ok(Math.abs(whenAt(0.4).broken - 0.5) < 1e-9);
  assert.ok(whenAt(0.4).leaving > 0);
  assert.deepEqual([whenAt(0).broken, whenAt(0).leaving], [1, 0]);

  // What's broken isn't there for the next note
  const next = waterAfter(SETTLED_WATER, at(0.4), live({ strikes: 2 }), ATTACK, 5.1);
  assert.ok(Math.abs(next.left - 0.5) < 1e-9);
});
