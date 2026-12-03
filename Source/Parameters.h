#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "shared/ParameterSpecs.h"

//==============================================================================
namespace Parameters
{
    constexpr int versionHint = 1;

    inline const juce::ParameterID masterGainId { ParameterSpecs::masterGain.id, versionHint };
    inline const juce::ParameterID oscMixId { ParameterSpecs::oscMix.id, versionHint };
    inline const juce::ParameterID pitchBendId { ParameterSpecs::pitchBend.id, versionHint };
    inline const juce::ParameterID pitchBendRangeId { ParameterSpecs::pitchBendRange.id, versionHint };

    // For createParameterLayout: Osc Mix's text, as ui/src/oscMixText.ts
    juce::AudioParameterFloatAttributes withValueText (const ParameterSpecs::Spec&, juce::AudioParameterFloatAttributes);
}
