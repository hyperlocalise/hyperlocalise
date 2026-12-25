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
import { fn } from "storybook/test";

import { ContentEditorUnicodePanel } from "./unicode-panel";

const meta = {
  title: "Packages/Content editor/Inserting characters/Unicode Panel",
  component: ContentEditorUnicodePanel,
  args: { defaultOpen: true, onInsertCharacter: fn() },
} satisfies Meta<typeof ContentEditorUnicodePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Section: Story = {};

export const Tab: Story = { args: { variant: "tab" } };

export const ReadOnly: Story = { args: { canInsert: false } };
