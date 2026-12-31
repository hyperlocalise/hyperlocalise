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
import { createRef } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";

import { SAMPLE_VIDEO_DE } from "./video-samples.fixture";
import { VideoStage } from "./video-stage";

const meta = {
  title: "Packages/Content editor/Editing videos/Video Stage",
  component: VideoStage,
  args: {
    videoRef: createRef<HTMLVideoElement>(),
    src: SAMPLE_VIDEO_DE,
    title: "Localised",
    showsTitle: true,
    locale: "de",
    isMuted: true,
    startTime: 2,
    hasFailed: false,
    onPlayingChange: fn(),
    onTimeChange: fn(),
    onPlayPause: fn(),
    onError: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof VideoStage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { src: null, isLoading: true } };

export const Failed: Story = {
  args: { hasFailed: true },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Reload preview" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
