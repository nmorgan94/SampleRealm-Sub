// A pool of liquid metal, shaken by the note, with pieces of steel floating round it. A light for each oscillator: Osc 2's
// goes round once for each beat heard, and the steel rises with it
import { memo, useMemo } from 'react';
import { ShaderCanvas, type OnChange, type Uniforms } from '@samplerealm/modules/editor/ShaderCanvas.tsx';
import { EnvelopeStage, type Live, type SubBackend } from '../backend.ts';
import { EDITOR_WIDTH } from '../layout.ts';
import { poolUniforms, SETTLED_WATER, waterAfter, waterNow, type Settings } from './scene.ts';
import { POOL_FRAGMENT, poolMesh } from './shaders.ts';

// Down to the envelope
const HEIGHT = 364;

const MESH = poolMesh(EDITOR_WIDTH, HEIGHT);

const settingsOf = (backend: SubBackend): Settings => ({
  osc1Fine: backend.getValue('osc1Fine'),
  osc2Fine: backend.getValue('osc2Fine'),
  oscMix: backend.getValue('oscMix'),
  saturationDrive: backend.getValue('saturationDrive'),
  saturationDriveEnv: backend.getValue('saturationDriveEnv'),
});

function createPool(backend: SubBackend) {
  let live: Live | undefined;
  let water = SETTLED_WATER;
  let changed = true;

  const uniforms = (): Uniforms | null => {
    if (!live || (!changed && live.level === 0)) return null;
    changed = false;
    const seconds = performance.now() / 1000;
    return poolUniforms({ ...live, water: waterNow(water, live, seconds), seconds }, settingsOf(backend));
  };

  // Only for what can be seen. The settings can't in silence, and while a note sounds every frame reads them
  const onChange: OnChange = (listener) =>
    backend.onLive((next) => {
      const isSeen = !live || live.level > 0 || next.level > 0;
      if (live) water = waterAfter(water, live, next, backend.getValue('envAttack'), performance.now() / 1000);
      live = next;
      if (!isSeen) return;
      changed = true;
      listener();
    });

  return { uniforms, onChange };
}

// The pool in silence, where the settings don't show
const SILENT = poolUniforms(
  { note: 33, level: 0, beatPhase: 0, water: waterNow(SETTLED_WATER, { stage: EnvelopeStage.Idle, level: 0, releasedFrom: 0 }, 0), seconds: 0 },
  { osc1Fine: 0, osc2Fine: 0, oscMix: 0.5, saturationDrive: 0, saturationDriveEnv: 0 },
);

export const PoolPicture = memo(function PoolPicture({ backend }: { backend: SubBackend }) {
  const pool = useMemo(() => createPool(backend), [backend]);

  return (
    <ShaderCanvas
      className="absolute top-0 left-0"
      width={EDITOR_WIDTH}
      height={HEIGHT}
      mesh={MESH}
      fragment={POOL_FRAGMENT}
      uniforms={pool.uniforms}
      onChange={pool.onChange}
      restingUniforms={SILENT}
    />
  );
});
