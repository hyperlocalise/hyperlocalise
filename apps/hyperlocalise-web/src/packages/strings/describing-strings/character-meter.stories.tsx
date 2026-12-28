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

import { CharactersLeft, ContentEditorCharacterMeter } from "./character-meter";

const meta = {
  title: "Packages/Strings/Describing strings/Character Meter",
  component: ContentEditorCharacterMeter,
  tags: ["autodocs"],
  args: { count: 24, maxLength: 60 },
} satisfies Meta<typeof ContentEditorCharacterMeter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithinLimit: Story = {};

export const NearLimit: Story = { args: { count: 57 } };

export const OverLimit: Story = { args: { count: 71 } };

export const NoLimit: Story = { args: { maxLength: null } };

/** It still fits, so it is amber. Red starts one character later. */
export const AtTheLimit: Story = { args: { count: 60 } };

/** The details panel, where the bar has its own line. */
export const Panel: Story = { args: { variant: "panel", count: 71 } };

/** One plural form of several. */
export const WithoutBar: Story = { args: { bar: false } };

/** The end of a closed row, with no room for more. */
export const OnlyWhatToCut: Story = {
  render: () => <CharactersLeft count={71} maxLength={60} />,
};
