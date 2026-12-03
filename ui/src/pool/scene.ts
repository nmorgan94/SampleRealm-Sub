// What the pool's shaders are given for a sound
import { clamp01 } from '@samplerealm/modules/editor/params.ts';
import { EnvelopeStage, type Live } from '../backend.ts';
import { driveEnvelopeModulation } from '../curves.ts';
import { frequencyOf } from '../notes.ts';

export interface Settings {
  osc1Fine: number;
  osc2Fine: number;
  oscMix: number;
  saturationDrive: number;
  saturationDriveEnv: number;
}

export interface Sound {
  note: number;
  level: number;
  beatPhase: number;
  water: WaterNow;
  // Any clock, for the pieces' own drift
  seconds: number;
}

// What the last note did to the water. Times are in seconds
interface Water {
  struckAt: number;
  formSeconds: number;
  // How much of the pattern still stood when it was struck
  left: number;
}

interface WaterNow {
  // How far the strike has run in from the edge. It goes on past 1, the middle
  sweep: number;
  // How much of the pattern stands
  formed: number;
  // The strike's height
  splash: number;
  // How far the release has broken the pattern up, from the middle, and the height of the rings that leaves
  broken: number;
  leaving: number;
}

// Beats a second where Osc 2's light starts to blur, and where it's a steady glow: faster than 30 frames a second can show
const BLUR_FROM = 5;
const BLUR_TO = 11;

// The pieces of steel round the pool
export const PIECES = 12;
// Where Osc 1's light stays, in radians from the back
export const OSC_1_AT = -0.5;

// How far the pieces rise with a whole note, where the pool's radius is about 1: always, with the oscillators in phase,
// and under Osc 2's light with them opposite
const RISE = 0.02;
const TOGETHER_RISE = 0.06;
const APART_RISE = 0.19;
const DRIFT = 0.015;
const STRIKE_DROP = 0.1;
// What a light gives every side while it's a steady glow: the mean of lobe
export const STEADY_LOBE = 0.3125;

// Semitones from one pattern to the next, and how many waves cross in each
const SEMITONES_PER_PATTERN = 4.5;
const LOWEST_PATTERN_NOTE = 20;
const PATTERN_FOLDS = [2, 3, 4, 5, 6, 4];

// The waves it takes for a pattern to stand
const CYCLES_TO_FORM = 8;
// A note quieter than this leaves less than all of its pattern to the next
const LEAVES_ALL = 0.3;
const LONGEST_SWEEP = 100;

const smooth = (value: number) => clamp01(value) ** 2 * (3 - 2 * clamp01(value));

export const SETTLED_WATER: Water = { struckAt: -Infinity, formSeconds: 1, left: 0 };

export const formSecondsOf = (note: number, attack: number) => attack + CYCLES_TO_FORM / frequencyOf(note);

export function waterNow({ struckAt, formSeconds, left }: Water, { stage, level, releasedFrom }: Pick<Live, 'stage' | 'level' | 'releasedFrom'>, now: number): WaterNow {
  const sweep = Math.min(LONGEST_SWEEP, (now - struckAt) / formSeconds);
  const broken = stage === EnvelopeStage.Release && releasedFrom > 0 ? clamp01(1 - level / releasedFrom) : 0;
  return { sweep, formed: left + (1 - left) * smooth(sweep), splash: 1 - left / 2, broken, leaving: broken * Math.sqrt(level * releasedFrom) };
}

export function waterAfter(water: Water, before: Live, next: Live, attack: number, now: number): Water {
  if (next.strikes === before.strikes) return water;

  const { formed, broken } = waterNow(water, before, now);
  return { struckAt: now, formSeconds: formSecondsOf(next.note, attack), left: formed * (1 - broken) * smooth(before.level / LEAVES_ALL) };
}

const beatRate = (note: number, { osc1Fine, osc2Fine }: Settings) =>
  Math.abs(frequencyOf(note + osc2Fine / 100) - frequencyOf(note + osc1Fine / 100));

// As lobe in the shaders
const lobe = (angle: number, lightAt: number) => (0.5 + 0.5 * Math.cos(angle - lightAt)) ** 3;

// How high each piece floats: level while the oscillators are in phase, or one is alone, and highest under Osc 2's light
// as they pull apart. A strike knocks them all down
function risesOf({ level, beatPhase, water, seconds }: Sound, oscMix: number, blur: number) {
  // 0 in phase, and 1 where they cancel. Blurred, it's the mean over a beat
  const apart = 2 * oscMix * (1 - oscMix) * (1 - Math.cos(beatPhase) * (1 - blur));
  const dropped = STRIKE_DROP * water.splash * Math.exp(-3 * water.sweep);

  return Array.from({ length: PIECES }, (_, piece) => {
    // The shaders count pieces from the right, where an angle from the back is a quarter turn
    const angle = ((piece + 0.5) / PIECES) * 2 * Math.PI + Math.PI / 2;
    const underOsc2 = lobe(angle, OSC_1_AT + beatPhase) * (1 - blur) + STEADY_LOBE * blur;
    const drift = DRIFT * Math.sin(3 * seconds + 2.4 * piece);
    return level * (RISE + TOGETHER_RISE * (1 - apart) + APART_RISE * apart * underOsc2 + drift - dropped);
  });
}

// The two oscillators' sum, where 1 is both together
const swellOf = (oscMix: number, beatPhase: number) =>
  Math.hypot(1 - oscMix + oscMix * Math.cos(beatPhase), oscMix * Math.sin(beatPhase));

const foldsAt = (pattern: number) => PATTERN_FOLDS[((pattern % PATTERN_FOLDS.length) + PATTERN_FOLDS.length) % PATTERN_FOLDS.length]!;

export function poolUniforms(sound: Sound, settings: Settings) {
  const { note, level, beatPhase, water } = sound;
  const swell = swellOf(settings.oscMix, beatPhase);
  const pattern = (note - LOWEST_PATTERN_NOTE) / SEMITONES_PER_PATTERN;
  const blur = smooth((beatRate(note, settings) - BLUR_FROM) / (BLUR_TO - BLUR_FROM));

  return {
    osc1: Math.min(1, 2 - 2 * settings.oscMix),
    osc2: Math.min(1, 2 * settings.oscMix),
    blur,
    rises: risesOf(sound, settings.oscMix, blur),
    beatPhase,
    glow: level * (0.75 + 0.25 * swell),
    level,
    swell,
    drive: settings.saturationDrive * driveEnvelopeModulation(level, settings.saturationDriveEnv),
    ...water,
    foldsFrom: foldsAt(Math.floor(pattern)),
    foldsTo: foldsAt(Math.floor(pattern) + 1),
    foldsPart: smooth((pattern - Math.floor(pattern) - 0.3) / 0.4),
    waveNumber: 10 * 2 ** ((note - 33) / 22),
  };
}
