#pragma once

#include <juce_core/juce_core.h>
#include <cmath>

//==============================================================================
class SineOscillator
{
public:
    void prepare (double newSampleRate)
    {
        sampleRate = newSampleRate;
        updatePhaseIncrement();
        restart();
    }

    void restart() noexcept
    {
        phase = 0.0;
        oldWaveGain = 0.0f;
    }

    /** For while it's heard: the old wave fades out under the new one, so it doesn't click. */
    void restartSmoothly() noexcept
    {
        // Only just restarted, and cutting that fade short would click
        if (oldWaveGain > 0.0f)
            return;

        oldWaveAhead = phase;
        phase = 0.0;
        oldWaveGain = 1.0f;
    }

    void setFrequency (float newFrequencyHz)
    {
        frequency = newFrequencyHz;
        updatePhaseIncrement();
    }

    float renderSample()
    {
        auto sample = static_cast<float> (std::sin (phase));

        if (oldWaveGain > 0.0f)
        {
            sample += oldWaveGain * (static_cast<float> (std::sin (phase + oldWaveAhead)) - sample);
            oldWaveGain -= static_cast<float> (1.0 / (restartSeconds * sampleRate));
        }

        phase += phaseIncrement;
        if (phase >= juce::MathConstants<double>::twoPi)
            phase -= juce::MathConstants<double>::twoPi;

        return sample;
    }

    double getPhase() const noexcept { return phase; }

private:
    static constexpr double restartSeconds = 0.01;

    void updatePhaseIncrement()
    {
        phaseIncrement = juce::MathConstants<double>::twoPi * frequency / sampleRate;
    }

    double sampleRate = 44100.0;
    double phase = 0.0;
    double phaseIncrement = 0.0;
    double oldWaveAhead = 0.0;
    float oldWaveGain = 0.0f;
    float frequency = 440.0f;
};
