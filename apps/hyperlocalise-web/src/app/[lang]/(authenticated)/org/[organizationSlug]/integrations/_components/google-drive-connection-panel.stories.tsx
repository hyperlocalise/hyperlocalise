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
import { expect, userEvent, waitFor } from "storybook/test";

import { GoogleDriveConnectionPanel } from "./google-drive-connection-panel";
import {
  createGoogleDriveMswHandlers,
  createGoogleDrivePipeMswHandler,
} from "./google-drive-msw-handlers";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const meta = {
  title: "App/Integrations/Google Drive",
  component: GoogleDriveConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: { layout: "padded" },
} satisfies Meta<typeof GoogleDriveConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disconnected: Story = {
  parameters: { msw: { handlers: [createGoogleDrivePipeMswHandler()] } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("button", { name: "Connect" })).toBeVisible());
  },
};

export const Connected: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createGoogleDriveMswHandlers(),
        createGoogleDrivePipeMswHandler({ connected: true }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("My Drive/Docs")).toBeVisible());
  },
};

export const NeedsReauthorization: Story = {
  parameters: {
    msw: { handlers: [createGoogleDrivePipeMswHandler({ needsReauthorization: true })] },
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: {
    msw: {
      handlers: [
        ...createGoogleDriveMswHandlers(),
        createGoogleDrivePipeMswHandler({ connected: true }),
      ],
    },
  },
};
