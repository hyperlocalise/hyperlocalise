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
import { fn } from "storybook/test";

import { ContentEditorSegmentCheckbox } from "./string-checkbox";

const meta = {
  title: "Packages/Content editor/Changing strings/String Checkbox",
  component: ContentEditorSegmentCheckbox,
  args: { segmentId: "1", segmentKey: "checkout.total", onCheckedChange: fn() },
} satisfies Meta<typeof ContentEditorSegmentCheckbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotSelected: Story = {};

export const Selected: Story = { args: { checkedSegmentIds: new Set(["1"]) } };
