#pragma once

#include <algorithm>
#include <cmath>

//==============================================================================
/** Maps the amp envelope onto a drive multiplier for the Drive Env control.
    ui/src/curves.ts draws the same, and the web tests compare them.*/
inline float driveEnvelopeModulation (float env, float amount)
{
    const auto departure = std::max (0.0f, 1.0f - env);

    return amount >= 0.0f ? 1.0f - amount * departure
                          : 1.0f + amount * (1.0f - std::sqrt (departure));
}
