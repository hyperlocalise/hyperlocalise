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

/** One mark for each moment with text. */
export const Default: Story = {};

/** Marks that are close together go on lines of their own. */
export const CloseTogether: Story = { args: { elements: worstVideoRefinements.elements } };

export const TwentyTexts: Story = { args: { elements: crowdedVideoRefinements.elements } };

export const PlayingWithoutSound: Story = { args: { isPlaying: true, hasSound: false } };

export const NoText: Story = { args: { elements: [] } };

export const Disabled: Story = { args: { disabled: true } };

/** The buttons only ask: the video itself decides whether it plays. */
export const Buttons: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Play" }));
    await expect(args.onPlayPause).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Full screen" }));
    await expect(args.onFullscreen).toHaveBeenCalledOnce();
  },
};
