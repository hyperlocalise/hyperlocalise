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

import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { GoogleDriveFolderManagement } from "./google-drive-folder-management";
import { GoogleDriveFolderTree } from "./google-drive-folder-tree";
import {
  googleDriveFoldersFixture,
  googleDriveItemsFixture,
  googleDriveRootsFixture,
} from "./google-drive.fixture";

const meta = {
  title: "Packages/Integrations/Connecting Google Drive/Folders",
  component: GoogleDriveFolderManagement,
  args: {
    folders: googleDriveFoldersFixture,
    isLoading: false,
    isError: false,
    renderTree: ({ showTranslations: _showTranslations, ...tree }) => (
      <GoogleDriveFolderTree
        {...tree}
        drives={googleDriveRootsFixture}
        isLoading={false}
        loadError={null}
        onLoadFolder={async () => googleDriveItemsFixture}
      />
    ),
    onAddFolder: fn(async () => {}),
    onFoldersAdded: fn(),
    onRemoveFolder: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof GoogleDriveFolderManagement>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithFolders: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Remove" })[0]!);
    await expect(args.onRemoveFolder).toHaveBeenCalledWith("connected-docs");
  },
};

export const AddFolder: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand My Drive" }));
    await userEvent.click(await canvas.findByRole("checkbox", { name: "Campaigns" }));
    await userEvent.click(canvas.getByRole("button", { name: "Add folders" }));
    await waitFor(() => expect(args.onFoldersAdded).toHaveBeenCalled());
    await expect(args.onAddFolder).toHaveBeenCalledWith({
      folderId: "folder-campaigns",
      name: "Campaigns",
      pathLabel: "My Drive/Campaigns",
      driveId: null,
    });
  },
};

export const NothingConnected: Story = { args: { folders: [] } };

/** Someone who may not change it sees what is connected, and nothing to choose from. */
export const ReadOnly: Story = {
  decorators: [
    (Story) => (
      <ViewOnlyFields>
        <Story />
      </ViewOnlyFields>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByText("My Drive/Docs")).toBeVisible();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Browse folders")).not.toBeInTheDocument();
  },
};

export const Loading: Story = { args: { folders: [], isLoading: true } };

export const LoadFailed: Story = { args: { folders: [], isError: true } };
