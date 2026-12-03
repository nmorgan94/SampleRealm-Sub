import { memo, useMemo, useState } from 'react';
import { EditorRootContext } from '@samplerealm/modules/editor/editorRoot.ts';
import { HeaderBar, type HeaderLayout } from '@samplerealm/modules/editor/HeaderBar.tsx';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { useManual } from '@samplerealm/modules/editor/ManualOverlay.tsx';
import { usePrompt } from '@samplerealm/modules/editor/PromptOverlay.tsx';
import manualText from '../../Assets/Manual.md?raw';
import type { SubBackend } from './backend.ts';
import { Crossfader, Knob, LabeledControl, Segments } from './controls.tsx';
import { EnvelopeEditor } from './EnvelopeEditor.tsx';
import { EDITOR_HEIGHT, EDITOR_WIDTH } from './layout.ts';
import { createLiveLayer, LiveLayerCanvas, LiveLayerContext } from './LiveLayer.tsx';
import { MASTER_SECTION_WIDTH, MasterSection } from './MasterSection.tsx';
import { NoteScale } from './NoteScale.tsx';
import { PitchWheel } from './PitchWheel.tsx';
import { PoolPicture } from './pool/PoolPicture.tsx';

const HEADER_LAYOUT: HeaderLayout = {
  height: 54,
  edge: 22,
  titleWidth: 150,
  titleHeight: 22,
  gap: 24,
  controlsHeight: 24,
  meterWidth: MASTER_SECTION_WIDTH,
  meterInset: 6,
};

const MIDDLE = EDITOR_WIDTH / 2;

// Round the pool, the same on either side
const KNOB_SIZE = 58;
const KNOB_ROWS = [98, 188, 278] as const;
const NEAR_POOL = 88;
const NEAR_EDGE = 54;

const CROSSFADER_WIDTH = 190;
const CROSSFADER_TOP = 310;

const WHEEL = { x: 64, y: 376, height: 86 };

const ENVELOPE: Rect = { left: 186, top: 368, width: 498, height: 152 };
const ENVELOPE_KNOB_SIZE = 44;

function Title({ bounds }: { bounds: Rect }) {
  return (
    <h1 className="absolute flex items-baseline gap-2 leading-none whitespace-nowrap text-title" style={{ ...bounds, lineHeight: `${bounds.height}px` }}>
      <span className="text-[11px] font-normal text-dim">SampleRealm</span>
      <span className="text-[17px]">SUB</span>
    </h1>
  );
}

// The demo re-renders on every key press
export const SubEditor = memo(function SubEditor({ backend }: { backend: SubBackend }) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const layer = useMemo(() => createLiveLayer(backend), [backend]);
  const { prompt, overlay } = usePrompt();
  const manual = useManual(manualText);

  const crossfaderEnd = CROSSFADER_WIDTH / 2 + 10;

  return (
    <EditorRootContext.Provider value={root}>
      <LiveLayerContext.Provider value={layer}>
        <div
          ref={setRoot}
          className="relative overflow-hidden bg-linear-to-b from-background-top to-background-bottom font-display font-bold text-fg select-none"
          style={{ width: EDITOR_WIDTH, height: EDITOR_HEIGHT }}
          onContextMenu={(e) => e.target instanceof HTMLInputElement || e.preventDefault()}
        >
          <PoolPicture backend={backend} />

          {/* One layer over the picture, not one for each control */}
          <div className="absolute inset-0 isolate">
            <HeaderBar
              title={(bounds) => <Title bounds={bounds} />}
              width={EDITOR_WIDTH}
              layout={HEADER_LAYOUT}
              backend={backend}
              prompt={prompt}
              showManual={manual.showManual}
              meter={(bounds) => <MasterSection backend={backend} bounds={bounds} />}
            />

            <Knob backend={backend} id="osc1Fine" x={NEAR_POOL} y={KNOB_ROWS[0]} size={KNOB_SIZE} />
            <Knob backend={backend} id="saturationDrive" x={NEAR_EDGE} y={KNOB_ROWS[1]} size={KNOB_SIZE} />
            <Knob backend={backend} id="saturationDriveEnv" x={NEAR_POOL} y={KNOB_ROWS[2]} size={KNOB_SIZE} />

            <Knob backend={backend} id="osc2Fine" x={EDITOR_WIDTH - NEAR_POOL} y={KNOB_ROWS[0]} size={KNOB_SIZE} />
            <Knob backend={backend} id="glideTime" x={EDITOR_WIDTH - NEAR_EDGE} y={KNOB_ROWS[1]} size={KNOB_SIZE} />
            <div className="absolute" style={{ left: 604, top: 237 }}>
              <Segments backend={backend} id="glideMode" width={84} values={[1, 0]} />
            </div>
            <LabeledControl backend={backend} id="oscOctave" x={EDITOR_WIDTH - NEAR_POOL} y={276} width={136} control={(props) => <Segments {...props} />} />

            <LabeledControl backend={backend} id="oscMix" x={MIDDLE} y={CROSSFADER_TOP} width={CROSSFADER_WIDTH} valueOnHover control={(props) => <Crossfader {...props} />} />
            <span className="absolute text-[11px] leading-none text-osc1" style={{ right: MIDDLE + crossfaderEnd, top: CROSSFADER_TOP + 8 }}>Osc 1</span>
            <span className="absolute text-[11px] leading-none text-osc2" style={{ left: MIDDLE + crossfaderEnd, top: CROSSFADER_TOP + 8 }}>Osc 2</span>

            <PitchWheel backend={backend} x={WHEEL.x} y={WHEEL.y} wheelHeight={WHEEL.height} />
            <NoteScale bounds={{ left: WHEEL.x + 18, top: WHEEL.y, width: 96, height: WHEEL.height }} />

            <section className="absolute rounded-lg border border-line bg-panel" style={ENVELOPE} aria-label="Envelope" />
            <EnvelopeEditor backend={backend} bounds={{ left: ENVELOPE.left + 16, top: ENVELOPE.top + 16, width: 326, height: ENVELOPE.height - 32 }} />
            {['envAttack', 'envDecay', 'envSustain', 'envRelease'].map((id, i) => (
              <Knob key={id} backend={backend} id={id} x={ENVELOPE.left + 382 + (i % 2) * 74} y={ENVELOPE.top + 34 + Math.floor(i / 2) * 70} size={ENVELOPE_KNOB_SIZE} />
            ))}

            <span className="absolute right-4 bottom-1 text-[8px] leading-none font-normal text-dim">{`v${backend.info.version}`}</span>
          </div>
          <LiveLayerCanvas layer={layer} />
          {overlay}
          {manual.overlay}
        </div>
      </LiveLayerContext.Provider>
    </EditorRootContext.Provider>
  );
});
