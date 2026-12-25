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

import { GitLabEgressAddresses } from "./gitlab-egress-addresses";

const meta = {
  title: "Packages/Integrations/Connecting repositories/GitLab outgoing addresses",
  component: GitLabEgressAddresses,
  args: { addresses: ["203.0.113.10", "203.0.113.11"], isLoading: false },
  parameters: { layout: "padded" },
} satisfies Meta<typeof GitLabEgressAddresses>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Addresses: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("203.0.113.11")).toBeVisible();
  },
};

export const Loading: Story = { args: { addresses: [], isLoading: true } };

export const NotLoaded: Story = { args: { addresses: [] } };
