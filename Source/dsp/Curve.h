#pragma once

#include <algorithm>
#include <cmath>

//==============================================================================
/** Bends a 0..1 progress value, as SampleRealm Drums does. Positive tension moves quickly at first and
    eases into the end, like an exponential decay, negative starts slowly and accelerates, and zero leaves
    it linear.
*/
inline float shapeProgress (float progress, float tension)
{
    constexpr float minimumTension = 0.0005f;
    constexpr float maximumRate = 10.0f;

    if (progress <= 0.0f || progress >= 1.0f || std::abs (tension) < minimumTension)
        return std::clamp (progress, 0.0f, 1.0f);

    const auto rate = tension * maximumRate;
    return std::expm1 (-rate * progress) / std::expm1 (-rate);
}
