import type { PluginBackend } from '@samplerealm/modules/backend.ts';

export * from '@samplerealm/modules/backend.ts';

// As CurvedADSR::Stage
export const EnvelopeStage = { Idle: 0, Attack: 1, Decay: 2, Sustain: 3, Release: 4 } as const;
export type EnvelopeStage = (typeof EnvelopeStage)[keyof typeof EnvelopeStage];

// SubSynth::Live
export interface Live {
  // After the octave, glide and bend
  note: number;
  level: number;
  // How far Osc 2 is ahead in its cycle, in radians
  beatPhase: number;
  stage: EnvelopeStage;
  // Changes with each note that starts the envelope. 0 before the first
  strikes: number;
  // The level the last release started at
  releasedFrom: number;
}

export interface SubBackend extends PluginBackend {
  // Called with the values there are, then when they change
  onLive(listener: (live: Live) => void): () => void;
}
