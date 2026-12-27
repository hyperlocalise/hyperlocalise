"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";

import {
  crowdedVideoRefinements,
  sampleSpeech,
  SAMPLE_SPEECH_DE,
  SAMPLE_SPEECH_EN,
  sampleVideoRefinements,
  worstVideoRefinements,
} from "./video-samples.fixture";
import { videoTextState } from "./video-text-state";
import { VideoTimeline } from "./video-timeline";

const meta = {
  title: "Packages/Content editor/Editing videos/Video Timeline",
  component: VideoTimeline,
  args: {
    time: 6,
    duration: 12,
    isPlaying: false,
    hasSound: true,
    disabled: false,
    original: { locale: "en-US", sound: SAMPLE_SPEECH_EN },
    translation: { locale: "de-DE", sound: SAMPLE_SPEECH_DE },
    heard: "translation",
    onHeardChange: fn(),
    elements: sampleVideoRefinements.elements,
    stateOf: videoTextState,
    onSeek: fn(),
    onPlayPause: fn(),
    onSoundChange: fn(),
    onFullscreen: fn(),
    onOpenText: fn(),
    readTime: () => undefined,
  },
} satisfies Meta<typeof VideoTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The original above the line and its translation below it, and one mark for each moment with text. */
export const Default: Story = {};

/** Marks that are close together go on lines of their own. */
export const CloseTogether: Story = { args: { elements: worstVideoRefinements.elements } };

export const TwentyTexts: Story = { args: { elements: crowdedVideoRefinements.elements } };

export const PlayingWithoutSound: Story = { args: { isPlaying: true, hasSound: false } };

export const NoText: Story = { args: { elements: [] } };

export const Disabled: Story = { args: { disabled: true } };

/** The strong sound is the one that people hear. */
export const HearsTheOriginal: Story = { args: { heard: "original" } };

/** What is still heard after the original has ended is amber. */
export const RunsTooLong: Story = {
  args: {
    duration: 15,
    translation: {
      locale: "de-DE",
      sound: sampleSpeech(15, [
        [0.7, 4],
        [4.6, 9.4],
        [9.8, 13.8],
      ]),
    },
  },
};

export const NotTranslated: Story = { args: { translation: null, heard: "original" } };

/** The sound of the original is still being read, and the translation has none. */
export const WithoutWaves: Story = {
  args: {
    original: { locale: "en-US", sound: "loading" },
    translation: { locale: "de-DE", sound: "none" },
  },
};

/** More than an hour, languages with long names or without a flag, and speech that never stops. */
export const WorstCase: Story = {
  args: {
    time: 3700,
    duration: 3900,
    elements: worstVideoRefinements.elements,
    original: { locale: "zh-Hant-HK", sound: sampleSpeech(3725, [[0, 3725]]) },
    translation: { locale: "ar", sound: sampleSpeech(3900, [[0, 3900]]) },
  },
};

/** The buttons only ask: the video itself decides whether it plays. */
export const Buttons: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Play" }));
    await expect(args.onPlayPause).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Full screen" }));
    await expect(args.onFullscreen).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("radio", { name: /English/ }));
    await expect(args.onHeardChange).toHaveBeenCalledWith("original");
  },
};
