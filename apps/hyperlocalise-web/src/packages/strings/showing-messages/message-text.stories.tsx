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

import { MessageText } from "./message-text";

const meta = {
  title: "Packages/Strings/Showing messages/Message Text",
  component: MessageText,
  args: { text: "Hi {name}, open <b>{count} files</b>" },
} satisfies Meta<typeof MessageText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The translation has a placeholder that the source doesn't have. */
export const NotInSource: Story = {
  args: { text: "Öffne {datei}", source: "Open {file}" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Not in the source")).toBeInTheDocument();
  },
};

/** The source has a tag that the translation lacks. */
export const MissingInTranslation: Story = {
  args: { text: "Open <b>{file}</b>", translations: ["Öffne {file}</b>"] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Missing in the translation")).toBeInTheDocument();
  },
};

/** The file has a placeholder syntax of its own. */
export const CustomPlaceholders: Story = {
  args: { text: "Hello %%USER%%", placeholderPatterns: ["%%[A-Z]+%%"] },
};
