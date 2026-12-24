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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { createGoogleDriveMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/google-drive-msw-handlers";
import { googleDriveFoldersFixture } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/google-drive.fixture";
import { createDefaultWorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";

import { WorkspaceAutomationGoogleDriveSettings } from "./workspace-automation-google-drive-settings";

function GoogleDriveSettingsStory({ folderIds, error }: { folderIds: string[]; error?: string }) {
  const [form, setForm] = useState(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    googleDriveFolderIds: folderIds,
  }));
  return (
    <WorkspaceAutomationGoogleDriveSettings
      organizationSlug="acme"
      form={form}
      setForm={setForm}
      fieldErrors={error ? { googleDrive: error } : {}}
    />
  );
}

const meta = {
  title: "App/Automations/Google Drive settings",
  component: GoogleDriveSettingsStory,
  args: { folderIds: [] },
  parameters: { layout: "padded", msw: { handlers: createGoogleDriveMswHandlers() } },
} satisfies Meta<typeof GoogleDriveSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FolderSelected: Story = {
  args: { folderIds: [googleDriveFoldersFixture[0]!.id] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("checkbox", { name: "Docs" })).toBeChecked();
  },
};

export const NothingSelected: Story = { args: { error: "Choose at least one folder or file." } };

export const NothingConnected: Story = {
  parameters: { msw: { handlers: createGoogleDriveMswHandlers({ folders: [] }) } },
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
