import { browserStorage } from '@samplerealm/modules/browserStorage.ts';
import type { PresetStorage } from '@samplerealm/modules/demo/localPresets.ts';
import { workletBackend, type WorkletBackend } from '@samplerealm/modules/demo/workletBackend.ts';
import { UPDATE_HZ } from '@samplerealm/modules/editor/meter.ts';
import type { SubBackend, UiInfo } from '../backend.ts';
import { liveState } from '../live.ts';

// This plugin's, as a site's demos share its storage. Unchanged, so saved presets stay
const STORAGE_KEY = 'samplerealm-sub-user-presets';

// processor.js posts the engine's live() about this often, as its `frames`
export const LIVE_FRAMES = { name: 'live', size: 'liveSize', perSecond: UPDATE_HZ };

const PITCH_WHEEL = 0xe0;

interface Options {
  // The factory preset files' text
  factoryPresets?: string[];
  // The page's own unless given
  storage?: PresetStorage;
}

export type DemoBackend = SubBackend & WorkletBackend;

// As PitchBendInput: the engine bends from the MIDI itself, and the on-screen wheel follows it
export function demoBackend(info: UiInfo, { factoryPresets = [], storage = browserStorage() }: Options = {}): DemoBackend {
  const backend = workletBackend(info, { storageKey: STORAGE_KEY, factoryPresets, storage });

  const live = liveState();
  backend.onMessage((data) => {
    if (data.type === 'frame' && data.frame instanceof Float32Array) live.update(Array.from(data.frame));
  });

  return {
    ...backend,
    onLive: live.onLive,
    midi: (bytes) => {
      backend.midi(bytes);

      if (((bytes[0] ?? 0) & 0xf0) !== PITCH_WHEEL) return;
      const offset = (((bytes[2] ?? 0) << 7) | (bytes[1] ?? 0)) - 8192;
      backend.showValue('pitchBend', offset / (offset < 0 ? 8192 : 8191));
    },
  };
}
