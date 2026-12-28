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
import { expect } from "storybook/test";

import { ReferenceFileViewerPane } from "./reference-file-viewer-pane";

const meta = {
  title: "Packages/Content Editor/Reading reference files/Reference File Viewer Pane",
  component: ReferenceFileViewerPane,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="flex h-140 w-108 max-w-full flex-col border border-border">
        <Story />
      </div>
    ),
  ],
  args: {
    filename: "tone-of-voice.md",
    content: {
      viewer: { type: "markdown" },
      text: "# Tone of voice\n\nFriendly, never cute\n\n| Say | Don't say |\n| --- | --- |\n| Sign in | Log in |\n",
      isCut: false,
    },
  },
} satisfies Meta<typeof ReferenceFileViewerPane>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Markdown: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Friendly, never cute")).toBeVisible();
  },
};

/** Notes in any language, right to left too. */
export const RightToLeftText: Story = {
  args: {
    filename: "notes.txt",
    content: { viewer: { type: "text" }, text: "لا تترجم اسم المنتج.\nQuick Pay", isCut: false },
  },
};
