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

import { GuidelineUploadSection } from "./guideline-upload-section";

const meta = {
  title: "Packages/Guidelines/Adding guidelines/Sources",
  component: GuidelineUploadSection,
  parameters: { layout: "padded" },
  args: { onStartMarkdownText: fn(), onStartNotion: fn(), onFilesSelected: fn() },
} satisfies Meta<typeof GuidelineUploadSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FileChosen: Story = {
  args: { selectedFile: { name: "brand-voice.md", size: 1204 } },
};

/** While editing, a file can be replaced but not removed. */
export const ReplaceOnly: Story = {
  args: {
    showTitle: false,
    allowRemove: false,
    onStartMarkdownText: undefined,
    selectedFile: { name: "legal.pdf", size: 48_000 },
  },
};
