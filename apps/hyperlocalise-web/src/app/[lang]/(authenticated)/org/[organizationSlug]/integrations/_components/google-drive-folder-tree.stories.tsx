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
import { createGoogleDriveMswHandlers } from "./google-drive-msw-handlers";
import { googleDriveFoldersFixture } from "./google-drive.fixture";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const meta = {
  title: "App/Integrations/Google Drive folder tree",
  component: GoogleDriveFolderTree,
  args: {
    organizationSlug: integrationsOrganizationSlug,
    selectedDriveIds: new Set<string>(),
    onToggle: fn(),
  },
  parameters: { layout: "padded", msw: { handlers: createGoogleDriveMswHandlers() } },
} satisfies Meta<typeof GoogleDriveFolderTree>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Browse: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Expand My Drive" }));
    await waitFor(async () => expect(await canvas.findByText("Campaigns")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("Launch brief")).toBeVisible());
  },
};

export const EmptyFolder: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ items: [] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Expand My Drive" }));
    await waitFor(async () => expect(await canvas.findByText("No items")).toBeVisible());
  },
};

export const ConnectedItemsOnly: Story = {
  args: {
    connectedItems: googleDriveFoldersFixture,
    selectedDriveIds: new Set([googleDriveFoldersFixture[0]!.folderId]),
  },
};

export const ReadOnly: Story = { args: { disabled: true } };

export const Loading: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ state: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Google Drive rejected the request.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};
