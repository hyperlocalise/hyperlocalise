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

import { ContentEditorSegmentMaxLengthEditor } from "./length-limit";

const meta = {
  title: "Packages/Content editor/Changing strings/Length Limit",
  component: ContentEditorSegmentMaxLengthEditor,
  args: { maxLength: 60, characterCount: 24, canEdit: true, onSave: fn() },
} satisfies Meta<typeof ContentEditorSegmentMaxLengthEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoLimitYet: Story = { args: { maxLength: undefined } };

export const Compact: Story = { args: { compact: true } };

export const ReadOnly: Story = { args: { canEdit: false } };
