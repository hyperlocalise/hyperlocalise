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

import { sampleVideoRefinements, worstVideoRefinements } from "./video-samples.fixture";
import { VideoTextKeys, VideoTextList, type VideoTextListProps } from "./video-text-list";
import { videoTextState } from "./video-text-state";

const meta = {
  title: "Packages/Content editor/Editing videos/Video Text List",
  component: VideoTextList,
  args: {
    id: "texts",
    elements: worstVideoRefinements.elements,
    sourceLocale: "en",
    targetLocale: "de",
    selectedId: null,
    time: 0,
    disabled: false,
    stateOf: videoTextState as VideoTextListProps["stateOf"],
    onSelect: fn(),
    onChange: fn(),
    onRemove: fn(),
    onRestore: fn(),
    onNext: fn(),
    onLeave: fn(),
  },
} satisfies Meta<typeof VideoTextList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Long and awkward texts, in every state a text of a video can be in. */
export const EveryState: Story = {};

export const Disabled: Story = { args: { disabled: true } };

/** Before the video is translated there is nothing to compare with, so no text has a state. */
export const NoTranslatedVideo: Story = {
  args: { elements: sampleVideoRefinements.elements, stateOf: () => null },
};

/** The keys, which stand above the list. */
export const KeysInWords: Story = { render: () => <VideoTextKeys /> };

/** Enter goes to the next text, and Shift with Enter writes a new line. */
export const Keys: Story = {
  tags: ["!autodocs"],
  args: { elements: sampleVideoRefinements.elements },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByDisplayValue("Geschenke mit Ausdauer"));
    await expect(args.onSelect).toHaveBeenCalledWith("headline");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await expect(args.onNext).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expect(args.onNext).toHaveBeenCalledWith("product");
    await userEvent.keyboard("{Escape}");
    await expect(args.onLeave).toHaveBeenCalledWith("headline");
  },
};
