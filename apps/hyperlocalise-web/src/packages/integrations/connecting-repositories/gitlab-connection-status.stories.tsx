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

import { GitLabConnectionStatus } from "./gitlab-connection-status";

const working = {
  working: true as const,
  abilities: { scopes: ["api"], canSend: true, expiresAt: "2027-11-05" },
  readsProjects: true,
};

const meta = {
  title: "Packages/Integrations/Connecting repositories/GitLab connection status",
  component: GitLabConnectionStatus,
  args: { check: working, maskedTokenSuffix: "••••abcd" },
  parameters: { layout: "padded" },
} satisfies Meta<typeof GitLabConnectionStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      /import files and send merge requests/,
    );
  },
};

export const ReadsOnly: Story = {
  args: {
    check: {
      ...working,
      abilities: { scopes: ["read_api"], canSend: false, expiresAt: null },
      readsProjects: false,
    },
  },
};

export const Checking: Story = { args: { check: "checking" } };

export const NotWorking: Story = {
  args: { check: { working: false, message: "The server refused this token." } },
};

export const NotChecked: Story = { args: { check: "unavailable" } };
