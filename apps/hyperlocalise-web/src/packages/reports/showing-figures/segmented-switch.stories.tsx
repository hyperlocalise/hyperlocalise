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

import { SegmentedSwitch } from "./segmented-switch";

const meta = {
  title: "Packages/Reports/Showing figures/Segmented Switch",
  component: SegmentedSwitch,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <SegmentedSwitch {...args} value={value} onChange={setValue} />;
  },
  args: {
    label: "Step",
    value: "translation",
    options: [
      { value: "translation", label: "Translation" },
      { value: "review", label: "Review" },
    ],
    onChange: () => undefined,
  },
} satisfies Meta<typeof SegmentedSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two or three choices, all in view. */
export const Default: Story = {};
