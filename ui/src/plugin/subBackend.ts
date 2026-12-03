// The C++ side of these names is createEditor in Source/PluginProcessor.cpp
import { getNativeFunction } from '@juce-framework/webview';
import { initialData, onEvent, pluginBackend } from '@samplerealm/modules/plugin/pluginBackend.ts';
import type { SubBackend } from '../backend.ts';
import { liveState } from '../live.ts';

export function subBackend(): SubBackend {
  const live = liveState(initialData<number[]>('live'));
  onEvent<number[]>('live', live.update);
  // Asked again once listening, in case a change came first
  void getNativeFunction('live')().then((values) => Array.isArray(values) && live.update(values));

  return { ...pluginBackend(), onLive: live.onLive };
}
