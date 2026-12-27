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
import { expect, userEvent, waitFor } from "storybook/test";

import {
  SAMPLE_VIDEO_DE,
  SAMPLE_VIDEO_EN,
} from "@/packages/content-editor/editing-videos/video-samples.fixture";

import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { VideoPlayer } from "./video-player";

const meta = {
  title: "UI/Video Player",
  component: VideoPlayer,
  tags: ["autodocs"],
  args: {
    src: SAMPLE_VIDEO_EN,
    label: "Winter campaign",
    picture: "small",
    sound: "original",
    tenths: false,
    canFullscreen: true,
  },
  argTypes: { src: { control: false }, videoRef: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof VideoPlayer>;

export default meta;
type Story = StoryObj<typeof VideoPlayer>;

/** The sound is drawn once people press Play, because that needs the whole file. */
export const Default: Story = {};

/** A translation has the color of its speaker, as in the editor. */
export const Translation: Story = { args: { src: SAMPLE_VIDEO_DE, sound: "translation" } };

/** `tenths` where people pick exact moments. */
export const Tenths: Story = { args: { tenths: true } };

/** In a side panel, the sound goes on a line of its own. */
export const Narrow: Story = {
  render: (args) => (
    <div className="w-64">
      <VideoPlayer {...args} tenths />
    </div>
  ),
};

/** `fill` takes the height that is left, such as in a file viewer. */
export const Fill: Story = {
  render: (args) => (
    <div className="h-64">
      <VideoPlayer {...args} picture="fill" />
    </div>
  ),
};

/** The buttons stay off for a video that can't be loaded. Say why with `onError`. */
export const Broken: Story = { args: { src: "data:video/webm;base64,AAAA" } };

/** Playing one stops the other. */
export const OneAtATime: Story = {
  tags: ["!autodocs"],
  render: (args) => (
    <Rows spacing="2u">
      <VideoPlayer {...args} label="First" />
      <VideoPlayer {...args} label="Second" src={SAMPLE_VIDEO_DE} sound="translation" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    const [first, second] = canvas.getAllByRole("button", { name: "Play" });
    // Browsers refuse sound without a real click, so these play without it.
    for (const mute of canvas.getAllByRole("button", { name: "Turn sound off" })) {
      await userEvent.click(mute);
    }
    await waitFor(() => expect(first).toBeEnabled());
    await waitFor(() => expect(second).toBeEnabled());
    await userEvent.click(first!);
    await waitFor(() => expect(first).toHaveAccessibleName("Pause"));
    await userEvent.click(second!);
    await waitFor(() => expect(second).toHaveAccessibleName("Pause"));
    await waitFor(() => expect(first).toHaveAccessibleName("Play"));
    await userEvent.click(second!);
  },
};
