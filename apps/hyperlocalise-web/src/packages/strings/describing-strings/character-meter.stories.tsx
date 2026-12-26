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

import { ContentEditorCharacterMeter } from "./character-meter";

const meta = {
  title: "Packages/Strings/Describing strings/Character Meter",
  component: ContentEditorCharacterMeter,
  args: { count: 24, maxLength: 60 },
} satisfies Meta<typeof ContentEditorCharacterMeter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithinLimit: Story = {};

export const NearLimit: Story = { args: { count: 57 } };

export const OverLimit: Story = { args: { count: 71 } };

export const NoLimit: Story = { args: { maxLength: null } };

/** One line of a grid cell. */
export const Inline: Story = { args: { variant: "inline" } };
