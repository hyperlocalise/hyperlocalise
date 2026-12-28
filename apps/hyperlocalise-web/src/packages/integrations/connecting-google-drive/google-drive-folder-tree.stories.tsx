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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { GoogleDriveFolderTree } from "./google-drive-folder-tree";
import {
  googleDriveFoldersFixture,
  googleDriveItemsFixture,
  googleDriveRootsFixture,
} from "./google-drive.fixture";

const meta = {
  title: "Packages/Integrations/Connecting Google Drive/Folder tree",
  component: GoogleDriveFolderTree,
  args: {
    drives: googleDriveRootsFixture,
    isLoading: false,
    loadError: null,
    selectedDriveIds: new Set<string>(),
    onLoadFolder: fn(async () => googleDriveItemsFixture),
    onToggle: fn(),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof GoogleDriveFolderTree>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Browse: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand My Drive" }));
    await waitFor(() => expect(canvas.getByText("Campaigns")).toBeVisible());
    await userEvent.click(canvas.getByRole("checkbox", { name: "Launch brief" }));
    await expect(args.onToggle).toHaveBeenCalled();
  },
};

export const EmptyFolder: Story = {
  args: { onLoadFolder: fn(async () => []) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand My Drive" }));
    await waitFor(() => expect(canvas.getByText("No items")).toBeVisible());
  },
};

export const FolderNotLoaded: Story = {
  args: {
    onLoadFolder: fn(async () => {
      throw new Error("Google Drive did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand My Drive" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Google Drive did not answer.",
    );
  },
};

export const ConnectedItemsOnly: Story = {
  args: {
    connectedItems: googleDriveFoldersFixture,
    selectedDriveIds: new Set([googleDriveFoldersFixture[0]!.folderId]),
  },
};

export const ReadOnly: Story = { args: { disabled: true } };

export const Loading: Story = { args: { drives: undefined, isLoading: true } };

export const LoadFailed: Story = {
  args: { drives: undefined, loadError: new Error("Google Drive rejected the request.") },
};
