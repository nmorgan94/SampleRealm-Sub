#include <catch2/catch_test_macros.hpp>

#include "TestHelpers.h"

using namespace TestHelpers;

// PresetManager's own behaviour is tested in SampleRealm-Modules; these are Sub's presets and its pitch bend

//==============================================================================
TEST_CASE_METHOD (ProcessorFixture, "Pitch bend doesn't mark the preset modified, but its range does", "[presets]")
{
    const auto& presets = processor.getPresetManager();

    setParameter (processor, Parameters::pitchBendId, 0.5f);
    CHECK_FALSE (presets.isModified());

    setParameter (processor, Parameters::pitchBendRangeId, 12.0f);
    CHECK (presets.isModified());
}

TEST_CASE_METHOD (ProcessorFixture, "Every shipped factory preset sets every parameter but the performance controls in range, and loads unmodified", "[presets]")
{
    auto& presets = processor.getPresetManager();
    REQUIRE_FALSE (presets.getFactoryPresets().isEmpty());

    for (const auto& data : AudioPluginAudioProcessor::createPresetConfig().factoryPresets)
    {
        const auto xml = juce::parseXML (data.toString());
        REQUIRE (xml != nullptr);
        const auto* state = xml->getChildByName (processor.getAPVTS().state.getType());
        REQUIRE (state != nullptr);

        for (const auto* spec : ParameterSpecs::all)
        {
            INFO (xml->getStringAttribute ("name") << ": " << spec->id);
            const auto* param = state->getChildByAttribute ("id", spec->id);

            if (spec->isPerformanceControl)
            {
                CHECK (param == nullptr);
                continue;
            }

            REQUIRE (param != nullptr);
            const auto value = param->getStringAttribute ("value").getFloatValue();
            CHECK (value >= spec->min);
            CHECK (value <= spec->max);
        }
    }

    for (const auto& preset : presets.getFactoryPresets())
    {
        INFO (preset.name);
        CHECK (presets.loadPreset (preset));
        CHECK (presets.getCurrent().name == preset.name);
        CHECK_FALSE (presets.isModified());
    }
}
