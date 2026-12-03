// This plugin's shipped presets in the demo. The rest is tested in SampleRealm-Modules
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parsePreset } from '@samplerealm/modules/demo/localPresets.ts';
import { parseState } from '@samplerealm/modules/demo/workletBackend.ts';
import { memoryStorage } from '@samplerealm/modules/testing/presets.ts';
import { demoBackend } from '../../src/demo/demoBackend.ts';
import { info } from '../engine.ts';

test('every shipped factory preset sets every parameter but the performance controls in range, and loads unmodified', async () => {
  const folder = new URL('../../../Assets/Presets/', import.meta.url);
  const files = readdirSync(folder).filter((file) => file.endsWith('.sub')).map((file) => readFileSync(new URL(file, folder), 'utf8'));
  assert.notEqual(files.length, 0);
  const { presets, getValue } = demoBackend(info, { factoryPresets: files, storage: memoryStorage() });

  for (const xml of files) {
    const { name, category, values } = parsePreset(xml, parseState);

    await presets.load({ name, category, isFactory: true });
    assert.deepEqual(presets.status(), { current: { name, category, isFactory: true }, modified: false });

    for (const { id, min, max, defaultValue, isPerformanceControl } of info.params) {
      if (isPerformanceControl) {
        assert.equal(values[id], undefined, `${name}: ${id}`);
        assert.equal(getValue(id), defaultValue, `${name}: ${id}`);
        continue;
      }

      const value = values[id];
      assert.ok(value !== undefined && value >= min && value <= max, `${name}: ${id} is ${value}`);
      assert.equal(getValue(id), value, `${name}: ${id}`);
    }
  }
});
