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

import { ProjectFilesEmpty } from "./project-files-empty";

const meta = {
  title: "Packages/Files/Browsing files/No Files",
  component: ProjectFilesEmpty,
  parameters: { layout: "padded" },
  args: { isProviderProject: false, canUpload: true, syncLink: <a href="#sync" /> },
} satisfies Meta<typeof ProjectFilesEmpty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A project whose files come from another TMS. */
export const ConnectedTms: Story = {
  args: { isProviderProject: true, canUpload: false },
};

/** Someone who may not add files isn't told to. */
export const CannotUpload: Story = {
  args: { canUpload: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No files yet")).toBeVisible();
    await expect(canvas.queryByText(/Use Add files above/)).toBeNull();
    await expect(canvas.queryByRole("link")).toBeNull();
  },
};
