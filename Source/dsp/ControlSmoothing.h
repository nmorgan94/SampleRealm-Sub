#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

/** Longer than the gap between a dragged control's values, so they join up. */
inline constexpr double controlSmoothingSeconds = 0.03;

/** Glides to a control's new value while a note is heard, and has it at once in silence. */
inline void moveControl (juce::SmoothedValue<float>& control, float value, bool isHeard) noexcept
{
    if (isHeard)
        control.setTargetValue (value);
    else
        control.setCurrentAndTargetValue (value);
}
