// What both backends do with SubSynth::Live::values
import { LOW_POWER_TICKS_PER_DRAW, pageLowPower } from '@samplerealm/modules/editor/lowPower.ts';
import { UPDATE_HZ } from '@samplerealm/modules/editor/meter.ts';
import { EnvelopeStage, listenerSet, type Live } from './backend.ts';

const STAGES = Object.values(EnvelopeStage);

export const toLive = ([note = 0, level = 0, beatPhase = 0, stage = 0, strikes = 0, releasedFrom = 0]: readonly number[]): Live => ({
  note,
  level,
  beatPhase,
  stage: STAGES[stage] ?? EnvelopeStage.Idle,
  strikes,
  releasedFrom,
});

// The displays' rate: half of it while the UI is low power
const displayTicks = () => (pageLowPower().on() ? LOW_POWER_TICKS_PER_DRAW : 1);

// Tells its listeners only of changes, and of the last values once they stop coming. Keeps those for a listener that
// comes later
export function liveState(initial: readonly number[] = [], ticksPerDraw = displayTicks) {
  const listeners = listenerSet<[live: Live]>();
  let values = initial;
  let told = toLive(initial);
  let ticksToDraw = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const tell = (next: Live) => {
    told = next;
    listeners.notify(told);
  };

  return {
    update: (next: readonly number[]) => {
      if (next.every((value, i) => value === values[i])) return;
      values = next;
      const live = toLive(next);
      clearTimeout(timer);

      if (ticksToDraw > 0) {
        ticksToDraw--;
        timer = setTimeout(() => tell(live), (1000 * ticksPerDraw()) / UPDATE_HZ);
        return;
      }

      ticksToDraw = ticksPerDraw() - 1;
      tell(live);
    },
    onLive: (listener: (live: Live) => void) => {
      listener(told);
      return listeners.add(listener);
    },
  };
}
