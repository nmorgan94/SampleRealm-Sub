#pragma once

#include <juce_audio_basics/juce_audio_basics.h>
#include "ControlSmoothing.h"
#include "CurvedADSR.h"
#include "DriveEnvelopeModulation.h"
#include "Glide.h"
#include "Oscillator.h"
#include "Saturator.h"

//==============================================================================
class SubBassVoice
{
public:
    struct Params
    {
        int octave = 0;
        float osc1Fine = 0.0f, osc2Fine = 0.0f;
        float oscMix = 0.5f;
        CurvedADSR::Parameters envelope;
        float saturationDrive = 0.2f;
        float saturationDriveEnv = 0.0f;
        float glideTime = 0.0f;
        GlideMode glideMode = GlideMode::fixedRate;
        float pitchBendRange = 2.0f;
    };

    void prepare (double sampleRate);
    void setParameters (const Params& newParams);

    void noteOn (int midiNoteNumber, bool retrigger);
    void noteOff();
    void setPitchBend (float normalisedBend);
    bool isActive() const { return adsr.isActive(); }

    // After the octave, glide and bend
    float getSoundingNote() const { return soundingNote; }
    float getEnvelopeLevel() const { return adsr.getLevel(); }
    CurvedADSR::Stage getEnvelopeStage() const { return adsr.getStage(); }
    float getReleasedFrom() const { return adsr.getReleasedFrom(); }
    // How far oscillator 2 is ahead in its cycle, in radians from 0 to 2 pi
    float getBeatPhase() const;

    void renderNextBlock (juce::AudioBuffer<float>& buffer, int startSample, int numSamples);

private:
    void updateOscillatorFrequencies (float noteNumber);

    SineOscillator osc1, osc2;
    CurvedADSR adsr;
    Saturator saturator;
    GlideProcessor glide;
    juce::SmoothedValue<float> bendNormalised, oscMix, saturationDrive;
    float soundingNote = 0.0f;

    Params params;
};
