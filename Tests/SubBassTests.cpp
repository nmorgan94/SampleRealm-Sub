#include <catch2/catch_test_macros.hpp>
#include <catch2/generators/catch_generators.hpp>
#include <catch2/matchers/catch_matchers_floating_point.hpp>

#include "LiveReader.h"
#include "TestHelpers.h"

using namespace TestHelpers;
using Catch::Matchers::WithinAbs;

namespace
{
    // Plays the same legato phrase for the same length at any block size, so tiny blocks still
    // get past the attack, glide into the second note and reach the release
    void playPhrase (AudioPluginAudioProcessor& processor, int numSamples)
    {
        constexpr int totalSamples = blockSize * 8;
        constexpr int glideSample = totalSamples / 4;
        constexpr int releaseSample = totalSamples / 2;
        constexpr int firstNote = 36;
        constexpr int secondNote = 48;

        // Both notes are released, because the voice only releases once no notes are held
        juce::MidiBuffer phrase;
        phrase.addEvent (juce::MidiMessage::noteOn (1, firstNote, 1.0f), 0);
        phrase.addEvent (juce::MidiMessage::noteOn (1, secondNote, 1.0f), glideSample);
        phrase.addEvent (juce::MidiMessage::noteOff (1, secondNote), releaseSample);
        phrase.addEvent (juce::MidiMessage::noteOff (1, firstNote), releaseSample);

        int firstNonFiniteBlockStart = -1;

        for (int start = 0; start < totalSamples; start += numSamples)
        {
            juce::AudioBuffer<float> buffer (2, numSamples);
            juce::MidiBuffer midi;
            midi.addEvents (phrase, start, numSamples, -start);

            processor.processBlock (buffer, midi);

            if (firstNonFiniteBlockStart < 0 && ! allSamplesFinite (buffer))
                firstNonFiniteBlockStart = start;
        }

        // One check per run, still naming the block where the output first went bad
        CAPTURE (firstNonFiniteBlockStart);
        CHECK (firstNonFiniteBlockStart == -1);
    }
}

//==============================================================================
TEST_CASE_METHOD (ProcessorFixture, "Osc Mix shows and reads its split, as ui/src/oscMixText.ts", "[parameters]")
{
    auto& oscMix = *processor.getAPVTS().getParameter (Parameters::oscMixId.getParamID());

    CHECK (oscMix.getText (oscMix.convertTo0to1 (0.13f), 100) == "87 / 13");
    CHECK_THAT (oscMix.convertFrom0to1 (oscMix.getValueForText ("30 / 70")), WithinAbs (0.7, 1.0e-4));
}

//==============================================================================
TEST_CASE_METHOD (ProcessorFixture, "Only mono or stereo output layouts are supported", "[buses]")
{
    using Set = juce::AudioChannelSet;

    // A synth has no input bus, so each layout is { {}, { output bus } }
    CHECK (processor.isBusesLayoutSupported ({ {}, { Set::mono() } }));
    CHECK (processor.isBusesLayoutSupported ({ {}, { Set::stereo() } }));

    CHECK_FALSE (processor.isBusesLayoutSupported ({ {}, { Set::create5point1() } }));
    CHECK_FALSE (processor.isBusesLayoutSupported ({ {}, { Set::quadraphonic() } }));
}

//==============================================================================
TEST_CASE ("The editor is told of silence while the host isn't processing, and of the note again after", "[editor]")
{
    SubSynth synth;
    synth.prepare (44100.0);
    synth.setSettings ({});

    juce::AudioBuffer<float> buffer { 1, 4096 };
    const auto process = [&] (const juce::MidiBuffer& midi = {}) { synth.process (buffer, midi); };

    juce::MidiBuffer noteOn;
    noteOn.addEvent (juce::MidiMessage::noteOn (1, 45, 1.0f), 0);
    process (noteOn);

    // In tune and held, so nothing but the count of blocks changes
    for (int block = 0; block < 20; ++block)
        process();

    const auto held = synth.getLive().values();
    constexpr size_t level = 1, stage = 3;
    REQUIRE (held[level] > 0.5f);

    LiveReader reader { synth.getLive(), 1000 };
    const auto justBefore = 1000 + LiveReader::stoppedAfterMs;
    CHECK (reader.read (justBefore) == held);

    process();
    REQUIRE (synth.getLive().values() == held);
    CHECK (reader.read (justBefore + 1) == held);

    const auto stopped = reader.read (justBefore + 2 + LiveReader::stoppedAfterMs);
    CHECK (stopped[level] == 0.0f);
    CHECK (stopped[stage] == 0.0f);

    process();
    CHECK (reader.read (justBefore + 3 + LiveReader::stoppedAfterMs) == held);
}

//==============================================================================
TEST_CASE_METHOD (ProcessorFixture, "State round trips into a new instance", "[state]")
{
    setParameter (processor, "masterGain", -12.0f);
    setParameter (processor, "envAttack", 1.5f);
    setParameter (processor, "envReleaseCurve", -0.75f);
    setParameter (processor, "oscOctave", -4.0f);
    setParameter (processor, "glideMode", 0.0f);
    restoreSessionShowing (processor, "Deep Sub", true);

    juce::MemoryBlock state;
    processor.getStateInformation (state);

    AudioPluginAudioProcessor restored;
    restored.setStateInformation (state.getData(), static_cast<int> (state.getSize()));

    CHECK_THAT (getParameter (restored, "masterGain"), WithinAbs (-12.0, 1.0e-4));
    CHECK_THAT (getParameter (restored, "envAttack"), WithinAbs (1.5, 1.0e-3));
    CHECK_THAT (getParameter (restored, "envReleaseCurve"), WithinAbs (-0.75, 1.0e-4));
    CHECK_THAT (getParameter (restored, "oscOctave"), WithinAbs (-4.0, 1.0e-6));
    CHECK_THAT (getParameter (restored, "glideMode"), WithinAbs (0.0, 1.0e-6));

    const auto current = restored.getPresetManager().getCurrent();
    CHECK (current.name == "Deep Sub");
    CHECK_FALSE (current.isFactory);
    CHECK (restored.getPresetManager().isModified());

    // Kept by the preset manager, not left on the parameters
    CHECK_FALSE (restored.getAPVTS().state.hasProperty ("presetName"));
}

TEST_CASE_METHOD (ProcessorFixture, "Invalid state is ignored", "[state]")
{
    setParameter (processor, "masterGain", -3.0f);
    setParameter (processor, "pitchBendRange", 7.0f);
    restoreSessionShowing (processor, "Keep Me", false);

    SECTION ("Random bytes")
    {
        const char garbage[] = "definitely not plugin state";
        processor.setStateInformation (garbage, static_cast<int> (sizeof (garbage)));
    }

    SECTION ("Empty data")
    {
        processor.setStateInformation (nullptr, 0);
    }

    SECTION ("Valid XML with the wrong root tag")
    {
        juce::MemoryBlock state;
        juce::AudioProcessor::copyXmlToBinary (juce::XmlElement ("SomethingElse"), state);
        processor.setStateInformation (state.getData(), static_cast<int> (state.getSize()));
    }

    CHECK_THAT (getParameter (processor, "masterGain"), WithinAbs (-3.0, 1.0e-4));
    CHECK_THAT (getParameter (processor, "pitchBendRange"), WithinAbs (7.0, 1.0e-6));
    CHECK (processor.getPresetManager().getCurrent().name == "Keep Me");
    CHECK_FALSE (processor.getPresetManager().isModified());
}

//==============================================================================
TEST_CASE_METHOD (ProcessorFixture, "Output stays finite across block sizes and settings", "[dsp]")
{
    // Includes a block larger than the size given to prepareToPlay, which some hosts send
    const auto numSamples = GENERATE (1, 64, blockSize, blockSize * 4);
    CAPTURE (numSamples);

    SECTION ("Defaults")
    {
        playPhrase (processor, numSamples);
    }

    SECTION ("Drive and output gain at maximum")
    {
        const auto driveEnv = GENERATE (-1.0f, 0.0f, 1.0f);
        CAPTURE (driveEnv);

        setParameter (processor, "saturationDrive", 1.0f);
        setParameter (processor, "saturationDriveEnv", driveEnv);
        setParameter (processor, "masterGain", 6.0f);
        playPhrase (processor, numSamples);
    }

    SECTION ("Envelope curves at extremes over short and long stages")
    {
        const auto curve = GENERATE (-1.0f, 1.0f);
        const auto stageSeconds = GENERATE (0.001f, 0.5f);
        CAPTURE (curve, stageSeconds);

        for (const auto* paramID : { "envAttackCurve", "envDecayCurve", "envReleaseCurve" })
            setParameter (processor, paramID, curve);

        for (const auto* paramID : { "envAttack", "envDecay", "envRelease" })
            setParameter (processor, paramID, stageSeconds);

        // A mid sustain keeps decay and release ramping, so the curves shape a real span
        setParameter (processor, "envSustain", 0.5f);
        playPhrase (processor, numSamples);
    }

    SECTION ("Glide at maximum in both modes")
    {
        const auto glideMode = GENERATE (0.0f, 1.0f);
        CAPTURE (glideMode);

        setParameter (processor, "glideTime", 1.0f);
        setParameter (processor, "glideMode", glideMode);
        playPhrase (processor, numSamples);
    }

    SECTION ("Pitch bend at the edge of the widest range")
    {
        const auto bend = GENERATE (-1.0f, 1.0f);
        CAPTURE (bend);

        setParameter (processor, "pitchBendRange", 24.0f);
        setParameter (processor, "pitchBend", bend);
        setParameter (processor, "oscOctave", -4.0f);
        playPhrase (processor, numSamples);
    }

    SECTION ("Oscillators detuned and mixed hard to one side")
    {
        const auto mix = GENERATE (0.0f, 1.0f);
        CAPTURE (mix);

        setParameter (processor, "oscMix", mix);
        setParameter (processor, "osc1Fine", -50.0f);
        setParameter (processor, "osc2Fine", 50.0f);
        playPhrase (processor, numSamples);
    }
}
