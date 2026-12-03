#include "SubSynth.h"
#include <algorithm>

//==============================================================================
void SubSynth::prepare (double sampleRate)
{
    voice.prepare (sampleRate);
    masterGain.reset (sampleRate, controlSmoothingSeconds);
}

void SubSynth::setSettings (const Settings& newSettings)
{
    moveControl (masterGain, juce::Decibels::decibelsToGain (newSettings.masterGainDb, -60.0f), voice.isActive());
    voice.setParameters (newSettings.voice);
}

void SubSynth::setPitchBend (float normalisedBend)
{
    voice.setPitchBend (normalisedBend);
}

void SubSynth::process (juce::AudioBuffer<float>& buffer, const juce::MidiBuffer& midi)
{
    buffer.clear();

    int currentSample = 0;

    for (const auto metadata : midi)
    {
        if (metadata.samplePosition > currentSample)
        {
            voice.renderNextBlock (buffer, currentSample, metadata.samplePosition - currentSample);
            currentSample = metadata.samplePosition;
        }

        handleMidiEvent (metadata.getMessage());
    }

    voice.renderNextBlock (buffer, currentSample, buffer.getNumSamples() - currentSample);

    masterGain.applyGain (buffer, buffer.getNumSamples());

    updateLive();
}

void SubSynth::updateLive()
{
    live.note = voice.getSoundingNote();
    live.level = voice.getEnvelopeLevel();

    // Not heard, so not a change to send
    if (live.level > 0.0f)
        live.beatPhase = voice.getBeatPhase();

    live.stage = static_cast<float> (voice.getEnvelopeStage());
    live.strikes = static_cast<float> (strikes);
    live.releasedFrom = voice.getReleasedFrom();
    ++live.blocks;
}

void SubSynth::handleMidiEvent (const juce::MidiMessage& message)
{
    if (message.isNoteOn())
    {
        const auto note = message.getNoteNumber();
        removeHeldNote (note);
        heldNotes.push_back (note);

        const auto isStrike = heldNotes.size() == 1;
        voice.noteOn (note, isStrike);

        if (isStrike)
            strikes = strikes % 1000 + 1;
    }
    else if (message.isNoteOff())
    {
        removeHeldNote (message.getNoteNumber());

        if (heldNotes.empty())
            voice.noteOff();
        else
            voice.noteOn (heldNotes.back(), false);
    }
    else if (message.isAllNotesOff() || message.isAllSoundOff())
    {
        heldNotes.clear();
        voice.noteOff();
    }
    else if (message.isPitchWheel())
        voice.setPitchBend (juce::MPEValue::from14BitInt (message.getPitchWheelValue()).asSignedFloat());
}

void SubSynth::removeHeldNote (int note)
{
    heldNotes.erase (std::remove (heldNotes.begin(), heldNotes.end(), note), heldNotes.end());
}
