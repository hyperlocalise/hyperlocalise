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
import { expect, waitFor } from "storybook/test";

import { GoogleDriveFolderManagement } from "./google-drive-folder-management";
import { createGoogleDriveMswHandlers } from "./google-drive-msw-handlers";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const meta = {
  title: "App/Integrations/Google Drive folders",
  component: GoogleDriveFolderManagement,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false },
  parameters: { layout: "padded" },
} satisfies Meta<typeof GoogleDriveFolderManagement>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithFolders: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers() } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("My Drive/Docs")).toBeVisible());
  },
};

export const NothingConnected: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ folders: [] }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/Nothing connected yet/)).toBeVisible(),
    );
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: { msw: { handlers: createGoogleDriveMswHandlers() } },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ state: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Could not load Google Drive folders.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};
