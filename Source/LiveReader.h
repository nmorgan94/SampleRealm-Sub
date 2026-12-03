#pragma once

#include "dsp/SubSynth.h"

//==============================================================================
/** Reads what the sound is doing for the editor: silence once the host stops processing, even in the middle of a note. */
class LiveReader
{
public:
    // Longer than the largest blocks hosts use
    static constexpr juce::uint32 stoppedAfterMs = 250;

    LiveReader (const SubSynth::Live& liveToRead, juce::uint32 nowMs)
        : live (liveToRead), lastBlocks (liveToRead.blocks), lastBlockAt (nowMs)
    {
    }

    SubSynth::Live::Values read (juce::uint32 nowMs)
    {
        if (const auto blocks = live.blocks.load(); blocks != lastBlocks)
        {
            lastBlocks = blocks;
            lastBlockAt = nowMs;
        }

        return nowMs - lastBlockAt > stoppedAfterMs ? live.silentValues() : live.values();
    }

private:
    const SubSynth::Live& live;
    juce::uint32 lastBlocks, lastBlockAt;
};
