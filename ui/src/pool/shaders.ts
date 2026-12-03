import type { Mesh } from '@samplerealm/modules/editor/ShaderCanvas.tsx';
import { OSC_1_AT, PIECES, STEADY_LOBE } from './scene.ts';

// Quads along a piece of steel, and round it
const ALONG = 26;
const ROUND = 28;
const VERTICES_PER_QUAD = 6;
// The floor and the liquid are a quad each
const FLAT_VERTICES = 2 * VERTICES_PER_QUAD;

type Vector = readonly [x: number, y: number, z: number];

// The eye is straight in front of the pool, so the view's right is the world's
const EYE: Vector = [0, 2.5, 3.2];
const AIM: Vector = [0, 0.06, 0];
// Editor pixels for a slope of 1 from the eye, and where the aim lands
const PIXELS_PER_SLOPE = 560;
const AIM_Y = 178;

const decimal = (value: number) => value.toFixed(6);
const vector = (values: Vector) => `vec3(${values.map(decimal).join(', ')})`;

function camera(width: number, height: number) {
  const down = AIM[1] - EYE[1];
  const away = AIM[2] - EYE[2];
  const distance = Math.hypot(down, away);
  const forward: Vector = [0, down / distance, away / distance];
  const up: Vector = [0, -forward[2], forward[1]];

  return `
const vec3 FORWARD = ${vector(forward)};
const vec3 UP = ${vector(up)};
const vec2 ZOOM = vec2(${decimal((2 * PIXELS_PER_SLOPE) / width)}, ${decimal((2 * PIXELS_PER_SLOPE) / height)});
const float LIFT = ${decimal(1 - (2 * AIM_Y) / height)};
`;
}

const SHARED = `
precision highp float;
precision highp int;

const float TURN = 6.2831853;
// The steel is a ring of radius 1 in PIECES, each this much of its share of the ring, and the liquid reaches to INSIDE.
// TALL is half the steel's height, and LIGHT how high its line of light is
const float PIECES = ${decimal(PIECES)};
const float SOLID = 0.93;
const float WIDE = 0.07;
const float TALL = 0.135;
const float INSIDE = 0.93;
const float LIGHT = 0.098;
const float OSC_1_AT = ${decimal(OSC_1_AT)};
// The middle of the ring, off the floor, and how far below it the liquid is
const vec3 CENTRE = vec3(0.0, 0.3, 0.0);
const float LIQUID_AT = -0.015;
const vec3 EYE = ${vector(EYE)};

// What a vertex belongs to
const int FLOOR = 0, LIQUID = 1, STEEL = 2;

// How high each piece has risen
uniform float rises[${PIECES}];
// Each oscillator's loudness, how far round Osc 2's light has gone, and 1 where it goes too fast to see
uniform float osc1, osc2, beatPhase, blur;
// How bright the lights are
uniform float glow;

// As --color-osc1 and --color-osc2
vec3 osc1Light() { return vec3(0.03, 0.92, 0.62) * osc1; }
vec3 osc2Light() { return vec3(0.72, 0.84, 1.0) * osc2; }

float lobe(vec2 direction, float angle) { return pow(0.5 + 0.5 * dot(direction, vec2(sin(angle), -cos(angle))), 3.0); }

// What the two lights give what's in this direction
vec3 lights(vec2 direction) {
  return (osc1Light() * lobe(direction, OSC_1_AT) + osc2Light() * mix(lobe(direction, OSC_1_AT + beatPhase), ${decimal(STEADY_LOBE)}, blur)) * glow;
}
`;

// The room a surface reflects: white lamps, and the two oscillators' lights overhead. soft is for the brushed steel
const ROOM = `
float spot(vec3 direction, float angle, float soft) {
  return exp((dot(direction, vec3(sin(angle) * 0.7, 0.714, -cos(angle) * 0.7)) - 1.0) * mix(46.0, 14.0, soft));
}

vec3 room(vec3 direction, float soft) {
  vec3 dark = mix(vec3(0.007, 0.0075, 0.009), vec3(0.06, 0.064, 0.074), smoothstep(-0.05, 1.0, direction.y));
  if (direction.y < 0.0) return dark;

  vec2 ceiling = direction.xz / max(direction.y, 0.001);
  float hoop = smoothstep(0.11 + soft * 0.5, 0.02, abs(length(ceiling - vec2(0.0, -0.55)) - 0.62)) * (1.0 - soft * 0.62);
  float back = smoothstep(0.2 + soft * 0.2, 0.02, abs(direction.y - 0.3)) * smoothstep(0.2, 0.95, -direction.z);
  float sides = smoothstep(0.3, 0.9, abs(direction.x)) * smoothstep(0.45, 0.08, abs(direction.y - 0.33));
  vec3 lamps = vec3(1.0, 0.99, 0.97) * hoop * 2.2 + vec3(0.86, 0.92, 1.0) * back * 0.5 + vec3(0.7, 0.78, 0.95) * sides * 0.26;
  vec3 overhead = osc1Light() * spot(direction, OSC_1_AT, soft) + osc2Light() * spot(direction, OSC_1_AT + beatPhase, soft) * (1.0 - blur);
  return dark + lamps + overhead * glow * 1.35;
}
`;

export const poolMesh = (width: number, height: number): Mesh => ({
  vertexCount: FLAT_VERTICES + PIECES * ALONG * ROUND * VERTICES_PER_QUAD,
  vertex: `#version 300 es
${SHARED}
${camera(width, height)}
const vec2 CORNERS[6] = vec2[](vec2(0, 0), vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(0, 1));

// The point in the world, and on the steel before it rose, where along goes from -1 to 1 in each piece
out vec3 position, onSteel, normal;
out float along;
flat out int kind;

vec4 project(vec3 point) {
  vec3 from = point - EYE;
  vec3 view = vec3(from.x, dot(from, UP), dot(from, FORWARD));
  return vec4(view.x * ZOOM.x, view.y * ZOOM.y + LIFT * view.z, view.z * 1.002 - 0.2, view.z);
}

// A point on a piece, from its place in the ring. Rounded every way
vec3 steelAt(float piece, float along_, float round_) {
  float end = pow(max(1.0 - pow(abs(along_), 24.0), 0.0), 0.25);
  vec2 section = vec2(cos(round_ * TURN), sin(round_ * TURN));
  section = sign(section) * sqrt(abs(section)) * end;
  float turn = (piece + 0.5 + along_ * 0.5 * SOLID) / PIECES * TURN;
  float radius = 1.0 - section.x * WIDE;
  return vec3(cos(turn) * radius, section.y * TALL, sin(turn) * radius);
}

void main() {
  vec2 corner = CORNERS[gl_VertexID % ${VERTICES_PER_QUAD}];
  kind = min(gl_VertexID / ${VERTICES_PER_QUAD}, STEEL);
  onSteel = vec3(0.0);
  normal = vec3(0.0, 1.0, 0.0);
  along = 0.0;

  if (kind == FLOOR) {
    vec2 screen = corner * 2.0 - 1.0;
    vec3 ray = vec3(screen.x / ZOOM.x, 0.0, 0.0) + UP * (screen.y - LIFT) / ZOOM.y + FORWARD;
    // The whole canvas looks down, so each corner has a place on the floor
    position = EYE - ray * EYE.y / ray.y;
    gl_Position = project(position);
    gl_Position.z = 0.9999 * gl_Position.w;
    return;
  }

  if (kind == LIQUID) {
    vec2 flat_ = (corner * 2.0 - 1.0) * (INSIDE + 0.06);
    position = CENTRE + vec3(flat_.x, LIQUID_AT, flat_.y);
    gl_Position = project(position);
    return;
  }

  int quad = (gl_VertexID - ${FLAT_VERTICES}) / ${VERTICES_PER_QUAD};
  int column = quad / ${ROUND};
  int piece = column / ${ALONG};
  float which = float(piece);
  // Closer together by the ends, which are rounded
  along = sin(((float(column % ${ALONG}) + corner.x) / ${decimal(ALONG)} - 0.5) * TURN / 2.0);
  float round_ = (float(quad % ${ROUND}) + corner.y) / ${decimal(ROUND)};
  onSteel = steelAt(which, along, round_);

  // Just short of the tip, which has no slope of its own
  float beside = clamp(along, -0.9999, 0.9999);
  normal = normalize(cross(
    steelAt(which, min(beside + 0.003, 0.9999), round_) - steelAt(which, max(beside - 0.003, -0.9999), round_),
    steelAt(which, beside, round_ + 0.004) - steelAt(which, beside, round_ - 0.004)
  ));

  // It moves out a little as it rises
  vec2 away = normalize(onSteel.xz) * 0.3;
  position = CENTRE + onSteel + vec3(away.x, 1.0, away.y) * rises[piece];
  gl_Position = project(position);
}`,
});

export const POOL_FRAGMENT = `#version 300 es
${SHARED}
${ROOM}
uniform vec2 resolution;
uniform float pixelRatio, time;
// The envelope, with the beating's rise and fall in swell, and the drive that the envelope leaves
uniform float level, swell, drive;
// How far the strike has run in from the edge, its height, and how much of the pattern stands
uniform float sweep, splash, formed;
// How far the release has broken it up, from the middle, and the height of the rings that run out
uniform float broken, leaving;
// The pattern: two counts of crossing waves and how far from one to the other, and how close the waves are
uniform float foldsFrom, foldsTo, foldsPart, waveNumber;

in vec3 position, onSteel, normal;
in float along;
flat in int kind;
out vec4 colour;

float grain(vec2 at) {
  at = fract(at * vec2(123.34, 456.21));
  at += dot(at, at + 45.32);
  return fract(at.x * at.y);
}

vec4 shown(vec3 light, float softness, float alpha) {
  vec3 screen = pow(light / (1.0 + light * softness), vec3(0.4545)) + (grain(gl_FragCoord.xy) - 0.5) / 255.0;
  return vec4(screen * alpha, alpha);
}

float stars(vec2 at, float size) {
  vec2 cell = floor(at / size);
  vec2 place = 0.2 + 0.6 * vec2(grain(cell + 1.3), grain(cell + 4.7));
  float away = length(fract(at / size) - place) * size;
  return step(0.7, grain(cell + 7.0)) * smoothstep(1.0, 0.2, away) * (0.15 + 0.85 * grain(cell + 9.1) * grain(cell + 2.2));
}

// Far below what floats: a soft shadow in a pool of its light
vec4 floorColour() {
  float from = dot(position.xz, position.xz);
  float shadow = exp(-from * 1.1);
  float pool = exp(-from * 0.26);
  vec2 outwards = position.xz / max(sqrt(from), 0.001);
  vec3 light = vec3(0.003) + vec3(0.0085, 0.0095, 0.0125) * pool * (1.0 - 0.75 * shadow) + lights(outwards) * 0.02 * exp(-abs(sqrt(from) - 1.25) * 2.0);

  // Into the editor's own background
  vec2 at = gl_FragCoord.xy / pixelRatio;
  vec2 fromEdge = min(gl_FragCoord.xy, resolution - gl_FragCoord.xy) / pixelRatio;
  float fade = smoothstep(0.0, 200.0, fromEdge.x) * smoothstep(0.0, 130.0, fromEdge.y);
  vec4 ground = shown(light, 0.0, fade);
  ground.rgb += vec3(0.75, 0.85, 1.0) * stars(at + 300.0, 34.0) * 0.35 * smoothstep(0.0, 70.0, fromEdge.y);
  return ground;
}

// Waves crossing from evenly spread directions
float crossing(vec2 at, float folds, float closeness, float shift) {
  float angle = TURN / 2.0 / folds;
  mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  vec2 direction = vec2(1.0, 0.0);
  float sum = 0.0;
  for (float i = 0.0; i < folds; i++) {
    sum += cos(dot(at, direction) * closeness + shift);
    direction = turn * direction;
  }
  return sum / sqrt(folds);
}

// Most notes are wholly in one pattern
float passing(vec2 at, float from, float to, float closeness, float shift) {
  if (foldsPart <= 0.0) return crossing(at, from, closeness, shift);
  if (foldsPart >= 1.0) return crossing(at, to, closeness, shift);
  return mix(crossing(at, from, closeness, shift), crossing(at, to, closeness, shift), foldsPart);
}

float heightAt(vec2 at) {
  float radius = length(at) / INSIDE;
  float front = broken * 1.35;
  float opened = 1.0 - smoothstep(front - 0.35, front, radius);
  float stands = smoothstep(1.0, 0.8, radius) * formed * (1.0 - opened);
  float pattern = 0.0;
  if (stands > 0.0) {
    pattern = passing(at, foldsFrom, foldsTo, waveNumber, 0.0);
    if (drive > 0.0) pattern += drive * 0.4 * passing(at, foldsTo, foldsFrom + 1.0, waveNumber * 2.0, 1.2);
    pattern = tanh(pattern * (1.0 + drive * 1.4)) * 0.82 * stands;
  }
  float leavingRings = cos((radius - time * 1.1) * waveNumber * 1.05) * opened * leaving;
  // Rings by the edge, and behind the strike's ring until the pattern stands up
  float behind = 1.0 - sweep * 1.34;
  pattern += cos(radius * waveNumber * 1.05) * (0.3 * smoothstep(0.7, 1.0, radius) + 0.45 * (1.0 - formed) * smoothstep(behind, behind + 0.25, radius));

  float fromRing = radius - 1.02 + sweep * 1.1;
  float ring = exp(-fromRing * fromRing * 110.0) * exp(-sweep) * 0.05 * splash * step(0.001, level);
  float still = 0.003 * sin(radius * 15.0 - time * 1.1);
  float shallow = min(1.15, 9.0 / waveNumber);
  return pattern * level * (0.6 + 0.4 * swell) * (0.056 + 0.02 * cos(time * 5.0)) * shallow + leavingRings * 0.045 * shallow + ring + still;
}

vec4 liquidColour() {
  vec3 ray = normalize(position - EYE);
  // Where the ray meets the waves
  vec2 at = position.xz;
  for (int i = 0; i < 3; i++) at = position.xz + ray.xz * heightAt(at) / ray.y;

  float radius = length(at);
  if (radius > INSIDE + 0.03) discard;

  const float STEP = 0.004;
  float height = heightAt(at);
  // It curves down at its edge, which the gaps show
  float lip = smoothstep(INSIDE - 0.05, INSIDE + 0.03, radius);
  vec2 outwards = at / max(radius, 0.001);
  vec3 up = normalize(vec3(height - heightAt(at + vec2(STEP, 0.0)), STEP, height - heightAt(at + vec2(0.0, STEP))));
  up = normalize(up + vec3(outwards.x, 0.0, outwards.y) * lip * lip * 1.6);
  vec3 reflected = reflect(ray, up);
  float shine = 0.5 + 0.5 * pow(1.0 - max(dot(up, -ray), 0.0), 4.0);

  // The reflected ray meets the inside of a piece, with its line of light, or goes between or over them to the room
  float a = max(dot(reflected.xz, reflected.xz), 0.0001);
  float b = dot(at, reflected.xz);
  float c = min(radius * radius - INSIDE * INSIDE, 0.0);
  float distance_ = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  vec2 hitAt = normalize(at + reflected.xz * distance_);
  float hitTurn = fract(atan(hitAt.y, hitAt.x) / TURN) * PIECES;
  float hitHeight = LIQUID_AT + reflected.y * distance_ - rises[min(int(hitTurn), int(PIECES) - 1)];
  float gap = smoothstep(SOLID * 0.5, SOLID * 0.5 + 0.06, abs(fract(hitTurn) - 0.5));
  vec3 hitLights = lights(hitAt);
  float fromLight = hitHeight - LIGHT;
  vec3 wall = vec3(0.012, 0.0125, 0.015) + hitLights * (exp(-abs(fromLight) * 9.0) * 0.5 + exp(-fromLight * fromLight * 2500.0) * 2.6);
  vec3 sky = room(reflected, 0.0) * 0.8 + room(normalize(reflected + vec3(0.03, 0.0, 0.04)), 0.0) * 0.3;
  vec3 light = mix(sky, wall, smoothstep(TALL + 0.02, TALL - 0.02, hitHeight) * (1.0 - gap)) * shine * vec3(0.94, 0.95, 0.97);

  float fromEdge = max(0.0, INSIDE - radius);
  light += lights(outwards) * (0.12 * exp(-fromEdge * 3.4) + 0.22 * exp(-fromEdge * 14.0)) * (0.5 + 0.5 * up.y);
  return shown(light * mix(0.35, 1.0, smoothstep(0.0, 0.05, fromEdge)), 0.35, 1.0);
}

vec4 steelColour() {
  vec3 outwards = normalize(normal), toEye = normalize(EYE - position);
  float facing = dot(outwards, toEye);
  if (facing <= 0.0) discard;

  float radius = length(onSteel.xz);
  float inner = smoothstep(INSIDE + 0.05, INSIDE + 0.01, radius);
  float fromEnd = 1.0 - abs(along);

  vec3 reflected = reflect(-toEye, outwards);
  float shine = 0.46 + 0.54 * pow(1.0 - facing, 5.0);
  vec3 light = (room(reflected, 1.0) * 0.7 + room(normalize(reflected + vec3(0.1, 0.12, 0.0)), 1.0) * 0.45) * shine * vec3(0.9, 0.93, 1.0);

  vec3 here = lights(normalize(onSteel.xz));
  float fromLight = abs(onSteel.y - LIGHT);
  float line = smoothstep(0.014, 0.005, fromLight) * inner * smoothstep(0.025, 0.05, fromEnd);
  light = mix(light, light * 0.35, inner) + here * (exp(-fromLight * fromLight * 800.0) * inner * 1.1 + inner * 0.2 + line * 2.2);
  light += (vec3(0.05) + min(dot(here, vec3(0.5)), 1.0) * 0.8) * line;
  light += here * 0.1 * smoothstep(TALL * 0.6, TALL, onSteel.y) * smoothstep(1.04, 0.95, radius);
  // The ends catch the light of the gap beside them
  light += here * 0.9 * smoothstep(0.04, 0.005, fromEnd) * smoothstep(1.06, 0.95, radius);

  // Its outline fades over the last pixel
  return shown(light, 0.4, clamp(facing / max(fwidth(facing), 0.0001), 0.0, 1.0));
}

void main() {
  if (kind == FLOOR) colour = floorColour();
  else if (kind == LIQUID) colour = liquidColour();
  else colour = steelColour();
}`;
