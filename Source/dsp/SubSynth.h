#pragma once

#include <juce_audio_basics/juce_audio_basics.h>
#include <array>
#include <atomic>
#include <vector>
#include "ControlSmoothing.h"
#include "SubBassVoice.h"

//==============================================================================
class SubSynth
{
public:
    struct Settings
    {
        SubBassVoice::Params voice;
        float masterGainDb = 0.0f;
    };

    // Written at the end of each block, for the editor
    struct Live
    {
        std::atomic<float> note { 0.0f }, level { 0.0f }, beatPhase { 0.0f };
        // CurvedADSR::Stage's number
        std::atomic<float> stage { 0.0f };
        // Notes that started the envelope, back to 1 after a thousand. 0 before the first
        std::atomic<float> strikes { 0.0f };
        // The level the last release started at
        std::atomic<float> releasedFrom { 0.0f };

        // In the order above
        using Values = std::array<float, 6>;
        Values values() const { return { note, level, beatPhase, stage, strikes, releasedFrom }; }
        Values silentValues() const { return { note, 0.0f, beatPhase, static_cast<float> (CurvedADSR::Stage::idle), strikes, releasedFrom }; }

        std::atomic<juce::uint32> blocks { 0 };
    };

    void prepare (double sampleRate);
    void setSettings (const Settings& newSettings);

    // -1..1
    void setPitchBend (float normalisedBend);

    void process (juce::AudioBuffer<float>& buffer, const juce::MidiBuffer& midi);

    const Live& getLive() const noexcept { return live; }

private:
    void handleMidiEvent (const juce::MidiMessage& message);
    void removeHeldNote (int note);
    void updateLive();

    SubBassVoice voice;
    std::vector<int> heldNotes;
    juce::SmoothedValue<float> masterGain;
    int strikes = 0;
    Live live;
};
