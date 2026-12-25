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

import { EmailIntegrationRow } from "./email-integration-row";

const inboundEmailAddress = "acme-0123456789abcdef@inbox.hyperlocalise.com";

const meta = {
  title: "Packages/Integrations/Connecting conversations/Email",
  component: EmailIntegrationRow,
  args: {
    emailAgent: { enabled: true, inboundEmailAddress },
    isLoading: false,
    isError: false,
    canManage: true,
    onEnabledChange: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof EmailIntegrationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByDisplayValue(inboundEmailAddress)).toBeVisible());
    await userEvent.click(canvas.getByRole("switch", { name: "Enable email agent" }));
    await expect(args.onEnabledChange).toHaveBeenCalledWith(false);
  },
};

export const Off: Story = {
  args: { emailAgent: { enabled: false, inboundEmailAddress: null } },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onEnabledChange).toHaveBeenCalledWith(true);
  },
};

export const ChangeFailed: Story = {
  args: {
    emailAgent: { enabled: false, inboundEmailAddress: null },
    onEnabledChange: fn(async () => {
      throw new Error("down");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't update the email agent",
    );
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { emailAgent: undefined, isLoading: true } };

export const LoadFailed: Story = { args: { emailAgent: undefined, isError: true } };
