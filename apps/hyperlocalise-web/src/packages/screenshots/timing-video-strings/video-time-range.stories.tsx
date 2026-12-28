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
import { useState } from "react";

import { VideoTimeRangeFields } from "./video-time-range";

const meta = {
  title: "Packages/Screenshots/Timing video strings/Video Time Range Fields",
  component: VideoTimeRangeFields,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <VideoTimeRangeFields {...args} value={value} onChange={setValue} />;
  },
  args: {
    value: { start: "0:01.5", end: "0:03" },
    durationMs: 4000,
    currentTime: () => "0:02",
    onChange: () => undefined,
  },
} satisfies Meta<typeof VideoTimeRangeFields>;

export default meta;
type Story = StoryObj<typeof meta>;

/** When a string is on screen. The buttons take the player's time. */
export const Default: Story = {};

/** The end is after the end of the recording. */
export const WrongRange: Story = { args: { value: { start: "0:01.5", end: "9:00" } } };
