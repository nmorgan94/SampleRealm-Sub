// The engine's note behaviour, which only these tests cover
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockSize, sampleRate } from '@samplerealm/modules/testing/engine.ts';
import { EnvelopeStage } from '../src/backend.ts';
import { toLive } from '../src/live.ts';
import { engine as freshEngine } from './engine.ts';

const noteOn = 0x90;
const noteOff = 0x80;
const pitchWheel = 0xe0;
const allNotesOff = 0xb0;

function engine() {
  const { engine: exports, set, renderBlocks } = freshEngine();

  // A pure sine, so zero crossings give the pitch
  set('oscOctave', 0);
  set('saturationDrive', 0);

  const play = (seconds: number) => Array.from(renderBlocks(Math.round(seconds * sampleRate))[0]!);

  const live = () => toLive(Array.from(new Float32Array(exports.memory.buffer, exports.live(), exports.liveSize())));

  return { set, midi: exports.midi, play, live };
}

const peak = (samples: number[]) => Math.max(...samples.map(Math.abs));

const frequency = (samples: number[]) => {
  let rising = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1]! < 0 && samples[i]! >= 0) rising++;
  return rising / (samples.length / sampleRate);
};

test('the ui info carries the version and every parameter as ParameterSpecs defines it', () => {
  const { info } = freshEngine();

  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.equal(new Set(info.params.map((p) => p.id)).size, info.params.length);
  assert.deepEqual(info.params.find((p) => p.id === 'envRelease'), {
    id: 'envRelease', name: 'Release', kind: 'real', min: 0.001, max: 5, defaultValue: 0.2,
    step: 0.001, skew: 0.3, unit: 's', choices: [],
  });
  assert.deepEqual(info.params.find((p) => p.id === 'glideMode')!.choices, ['Time', 'Rate']);
  assert.deepEqual(info.params.filter((p) => p.isPerformanceControl).map((p) => p.id), ['pitchBend']);
});

test('a held note sounds, finite and within full scale, an octave down with drive', () => {
  const e = engine();
  e.set('oscOctave', -1);
  e.set('saturationDrive', 0.4);
  e.midi(noteOn, 45, 100);

  const out = e.play(0.5);

  assert.ok(out.every(Number.isFinite));
  assert.ok(peak(out) > 0.1, `peak ${peak(out)}`);
  assert.ok(peak(out) <= 1, `peak ${peak(out)}`);
});

test('a note plays at its MIDI pitch', () => {
  const e = engine();
  e.midi(noteOn, 69, 100);

  assert.ok(Math.abs(frequency(e.play(0.5)) - 440) < 5);
});

test('a legato second note glides to its pitch instead of jumping', () => {
  const e = engine();
  e.set('glideTime', 0.4);
  e.midi(noteOn, 57, 100);
  e.play(0.2);
  e.midi(noteOn, 69, 100);

  const midGlide = frequency(e.play(0.4).slice(0.15 * sampleRate, 0.25 * sampleRate));
  const settled = frequency(e.play(0.5));

  assert.ok(midGlide > 240 && midGlide < 420, `mid-glide ${midGlide} Hz`);
  assert.ok(Math.abs(settled - 440) < 5, `settled ${settled} Hz`);
});

test('releasing the newer of two held notes returns to the older one', () => {
  const e = engine();
  e.midi(noteOn, 57, 100);
  e.midi(noteOn, 69, 100);
  e.play(0.2);
  e.midi(noteOff, 69, 0);

  assert.ok(Math.abs(frequency(e.play(0.5)) - 220) < 5);
});

test('releasing the only held note fades to silence within the release time', () => {
  const e = engine();
  e.set('envRelease', 0.2);
  e.midi(noteOn, 45, 100);
  e.play(0.3);
  e.midi(noteOff, 45, 0);

  const out = e.play(0.4);

  assert.ok(peak(out.slice(0, blockSize)) > 0.1);
  assert.equal(peak(out.slice(0.25 * sampleRate)), 0);
});

test('the pitch wheel at full up bends by the default two semitones', () => {
  const e = engine();
  e.midi(noteOn, 69, 100);
  e.midi(pitchWheel, 0x7f, 0x7f);
  e.play(0.1);

  const bent = 440 * 2 ** (2 / 12);
  assert.ok(Math.abs(frequency(e.play(0.5)) - bent) < 5);
});

test('moving the pitch bend parameter bends like the wheel', () => {
  const e = engine();
  e.midi(noteOn, 69, 100);
  e.set('pitchBend', -1);
  e.play(0.1);

  const bent = 440 * 2 ** (-2 / 12);
  assert.ok(Math.abs(frequency(e.play(0.5)) - bent) < 5);
});

test('the live note is the pitch heard, through the octave, a glide and a bend', () => {
  const e = engine();
  e.set('oscOctave', -1);
  e.set('glideTime', 0.4);
  e.set('glideMode', 0);
  e.midi(noteOn, 57, 100);
  e.play(0.1);
  assert.equal(e.live().note, 45);

  e.midi(noteOn, 69, 100);
  e.play(0.2);
  assert.ok(Math.abs(e.live().note - 51) < 0.1, `halfway ${e.live().note}`);

  e.play(0.3);
  e.set('pitchBend', 1);
  e.play(0.1);
  assert.equal(e.live().note, 59);
});

test('the live level follows the envelope to silence', () => {
  const e = engine();
  e.set('envAttack', 0.2);
  e.set('envSustain', 0.5);
  e.set('envDecay', 0.1);
  e.set('envRelease', 0.2);
  assert.equal(e.live().level, 0);

  e.midi(noteOn, 45, 100);
  e.play(0.1);
  assert.ok(Math.abs(e.live().level - 0.5) < 0.02, `attack ${e.live().level}`);

  e.play(0.4);
  assert.equal(e.live().level, 0.5);

  e.midi(noteOff, 45, 0);
  e.play(0.3);
  assert.equal(e.live().level, 0);
});

test('the live stage names the part of the envelope that is sounding', () => {
  const e = engine();
  e.set('envAttack', 0.1);
  e.set('envDecay', 0.1);
  e.set('envSustain', 0.5);
  e.set('envRelease', 0.1);
  const stages = [e.live().stage];
  const playTo = (seconds: number) => {
    e.play(seconds);
    stages.push(e.live().stage);
  };

  e.midi(noteOn, 45, 100);
  playTo(0.05);
  playTo(0.1);
  playTo(0.1);
  e.midi(noteOff, 45, 0);
  playTo(0.05);
  playTo(0.1);

  const { Idle, Attack, Decay, Sustain, Release } = EnvelopeStage;
  assert.deepEqual(stages, [Idle, Attack, Decay, Sustain, Release, Idle]);
});

test('the level a note was let go at is kept through its release', () => {
  const e = engine();
  e.set('envDecay', 1);
  e.set('envSustain', 0);
  e.set('envRelease', 1);
  e.midi(noteOn, 45, 100);
  e.play(0.3);
  const letGoAt = e.live().level;
  assert.ok(letGoAt > 0.1 && letGoAt < 0.9, `${letGoAt}`);

  e.midi(noteOff, 45, 0);
  e.play(0.2);
  assert.ok(e.live().level < letGoAt);
  assert.equal(e.live().releasedFrom, letGoAt);

  e.midi(allNotesOff, 123, 0);
  e.play(0.1);
  assert.equal(e.live().releasedFrom, letGoAt);
});

test('a held note that has decayed to nothing changes nothing for the editor', () => {
  const e = engine();
  e.set('osc2Fine', 20);
  e.set('envDecay', 0.1);
  e.set('envSustain', 0);
  e.midi(noteOn, 45, 100);
  e.play(0.3);
  const silent = e.live();
  e.play(0.1);

  assert.equal(silent.level, 0);
  assert.deepEqual(e.live(), silent);
});

test('the live beat turns once for each beat heard, and the other way with osc 2 flat', () => {
  const turned = (osc2Fine: number) => {
    const e = engine();
    e.set('osc1Fine', 0);
    e.set('osc2Fine', osc2Fine);
    e.midi(noteOn, 69, 100);
    e.play(0.1);
    const { beatPhase } = e.live();
    e.play(0.1);
    const moved = (e.live().beatPhase - beatPhase) / (2 * Math.PI);
    return moved - Math.round(moved);
  };

  const beatsIn = (cents: number, seconds: number) => 440 * (2 ** (cents / 1200) - 1) * seconds;
  assert.ok(Math.abs(turned(10) - beatsIn(10, 0.1)) < 0.01, `sharp ${turned(10)}`);
  assert.ok(Math.abs(turned(-10) - beatsIn(-10, 0.1)) < 0.01, `flat ${turned(-10)}`);
  assert.ok(Math.abs(turned(0)) < 1e-6, `in tune ${turned(0)}`);
});

test('only a note that starts the envelope is a strike', () => {
  const e = engine();
  e.midi(noteOn, 45, 100);
  e.play(0.05);
  assert.equal(e.live().strikes, 1);

  e.midi(noteOn, 57, 100);
  e.midi(noteOff, 57, 0);
  e.play(0.05);
  assert.equal(e.live().strikes, 1);

  e.midi(noteOff, 45, 0);
  e.midi(noteOn, 45, 100);
  e.play(0.05);
  assert.equal(e.live().strikes, 2);
});

const struckAgain = (e: ReturnType<typeof engine>, silence: number) => {
  e.midi(noteOff, 45, 0);
  e.play(silence);
  e.midi(noteOn, 45, 100);
  return e.play(0.3);
};

test('every strike from silence is the same, with the oscillators detuned or one alone', () => {
  for (const oscMix of [0, 0.5, 1]) {
    const e = engine();
    e.set('osc2Fine', 20);
    e.set('oscMix', oscMix);
    e.set('envRelease', 0.05);
    e.midi(noteOn, 45, 100);
    const first = e.play(0.3);

    for (const silence of [0.1, 0.13, 0.17]) assert.deepEqual(struckAgain(e, silence), first);
  }
});

test('back in tune after a detuned note, the next is at full level', () => {
  const e = engine();
  e.set('osc2Fine', 50);
  e.midi(noteOn, 45, 100);
  // Where they cancel
  e.play(0.155);
  assert.ok(Math.abs(e.live().beatPhase - Math.PI) < 0.5, `${e.live().beatPhase}`);
  e.set('osc2Fine', 0);

  for (const silence of [0.02, 0.5]) {
    const sustained = struckAgain(e, silence).slice(0.2 * sampleRate);
    assert.ok(Math.abs(peak(sustained) - 0.8) < 0.01, `peak ${peak(sustained)}`);
  }
});

const steepest = (samples: number[]) => samples.slice(1).reduce((most, sample, i) => Math.max(most, Math.abs(sample - samples[i]!)), 0);

test('a strike while the last note still rings does not click', () => {
  for (const held of [0.1, 0.103, 0.106, 0.109]) {
    const e = engine();
    e.set('envRelease', 2);
    e.midi(noteOn, 45, 100);
    const before = e.play(held);
    e.midi(noteOff, 45, 0);
    e.midi(noteOn, 45, 100);
    const step = steepest([...before.slice(-1), ...e.play(0.1)]);

    assert.ok(step < 0.03, `${held}: ${step}`);
  }
});

test('strikes faster than the last wave fades out do not click', () => {
  for (const apart of [0.0015, 0.004, 0.007, 0.012]) {
    const e = engine();
    e.set('envRelease', 2);
    e.midi(noteOn, 45, 100);
    const out = e.play(0.103);

    for (let strike = 0; strike < 8; strike++) {
      e.midi(noteOff, 45, 0);
      e.midi(noteOn, 45, 100);
      out.push(...e.play(apart));
    }

    assert.ok(steepest(out) < 0.03, `${apart}: ${steepest(out)}`);
  }
});

test('a legato note carries the wave and the beat on', () => {
  const e = engine();
  e.set('osc2Fine', 20);
  e.midi(noteOn, 45, 100);
  const before = e.play(0.2);
  const { beatPhase } = e.live();
  e.midi(noteOn, 47, 100);
  const after = e.play(0.01);

  assert.ok(beatPhase > 0.5 && e.live().beatPhase > beatPhase);
  assert.ok(steepest([...before.slice(-1), ...after]) < 0.03);
});

test('a decay ends on time while Sustain keeps moving', () => {
  for (const decayCurve of [-1, 0, 1]) {
    const e = engine();
    e.set('envAttack', 0.001);
    e.set('envDecay', 0.1);
    e.set('envDecayCurve', decayCurve);
    e.midi(noteOn, 45, 100);

    let seconds = 0;
    for (let moves = 0; seconds < 0.12; moves++) {
      e.set('envSustain', 0.2 + 0.1 * Math.sin(moves / 10));
      e.play(blockSize / sampleRate);
      seconds += blockSize / sampleRate;
    }

    assert.equal(e.live().stage, EnvelopeStage.Sustain, `${decayCurve}`);
    assert.ok(e.live().level < 0.35, `${decayCurve}: ${e.live().level}`);
  }
});

const DETUNED = { osc1Fine: -20, osc2Fine: 20 };
const MOVED: { id: string; from: number; to: number; settings?: Record<string, number> }[] = [
  { id: 'oscMix', from: 0, to: 1, settings: DETUNED },
  { id: 'masterGain', from: 0, to: -20 },
  { id: 'saturationDrive', from: 0, to: 0.6 },
  { id: 'envSustain', from: 0.8, to: 0.2 },
  // The decay is to end just after the last move
  { id: 'envSustain', from: 0.8, to: 0.2, settings: { envDecay: 0.2985 } },
];

for (const { id, from, to, settings = {} } of MOVED) {
  const withSettings = () => {
    const e = engine();
    Object.entries(settings).forEach(([setting, value]) => e.set(setting, value));
    return e;
  };

  test(`${id} moved quickly does not click, with ${JSON.stringify(settings)}`, () => {
    const held = (value: number) => {
      const e = withSettings();
      e.set(id, value);
      e.midi(noteOn, 33, 100);
      return steepest(e.play(0.5));
    };

    const e = withSettings();
    e.set(id, from);
    e.midi(noteOn, 33, 100);
    const out = e.play(0.22);

    // As a mouse sends it
    for (let i = 1; i <= 6; i++) {
      e.set(id, from + ((to - from) * i) / 6);
      out.push(...e.play(1 / 60));
    }
    out.push(...e.play(0.2));

    const most = 1.3 * Math.max(held(from), held(to));
    assert.ok(steepest(out) < most, `${steepest(out)}, not under ${most}`);
  });

  test(`${id} moved in silence is there from the next note's start, with ${JSON.stringify(settings)}`, () => {
    const after = (before: number) => {
      const e = withSettings();
      e.set(id, before);
      e.midi(noteOn, 45, 100);
      e.play(0.1);
      e.midi(noteOff, 45, 0);
      e.play(0.5);
      e.set(id, to);
      e.midi(noteOn, 45, 100);
      return e.play(0.5);
    };

    assert.deepEqual(after(from), after(to));
  });
}
