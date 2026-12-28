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
import { expect, fn } from "storybook/test";

import { WebhookDeliveries } from "./webhook-deliveries";
import { webhookDeliveriesFixture } from "./webhooks.fixture";

const meta = {
  title: "Packages/Workspace/Sending webhooks/Deliveries",
  component: WebhookDeliveries,
  parameters: { layout: "padded" },
  args: {
    deliveries: webhookDeliveriesFixture,
    isPending: false,
    isError: false,
    endpointEnabled: true,
    onRedeliver: fn(async () => {}),
  },
} satisfies Meta<typeof WebhookDeliveries>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Send again" }));
    await expect(args.onRedeliver).toHaveBeenCalledWith(webhookDeliveriesFixture[0]!.id);
  },
};

export const None: Story = { args: { deliveries: [] } };

export const EndpointOff: Story = { args: { endpointEnabled: false } };
