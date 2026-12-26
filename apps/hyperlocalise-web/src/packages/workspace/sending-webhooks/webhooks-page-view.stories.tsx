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
import { expect, fn, screen } from "storybook/test";

import { WebhookDeliveries } from "./webhook-deliveries";
import { webhookDeliveriesFixture, webhookEndpointsFixture } from "./webhooks.fixture";
import { WebhooksPageView } from "./webhooks-page-view";

const meta = {
  title: "Packages/Workspace/Sending webhooks/Webhooks page",
  component: WebhooksPageView,
  parameters: { layout: "padded" },
  args: {
    endpoints: webhookEndpointsFixture,
    isPending: false,
    isError: false,
    projects: [{ id: "proj_web", name: "Website" }],
    renderDeliveries: (endpoint) => (
      <WebhookDeliveries
        deliveries={webhookDeliveriesFixture}
        isPending={false}
        isError={false}
        endpointEnabled={endpoint.enabled}
        onRedeliver={fn(async () => {})}
      />
    ),
    onRetry: fn(),
    onReload: fn(async () => {}),
    onCreate: fn(async () => ({ secret: "example-signing-secret" })),
    onSetEnabled: fn(async () => {}),
    onSendTest: fn(async () => webhookDeliveriesFixture[0]!),
    onRotateSecret: fn(async () => ({
      secret: "example-rotated-secret",
      previousSecretExpiresAt: "2026-12-16T09:00:00.000Z",
    })),
    onDelete: fn(async () => {}),
  },
} satisfies Meta<typeof WebhooksPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The address answered with an error, so the reason shows and its deliveries open. */
export const TestFails: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: "Send test" }))[0]!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("http_500");
    await expect(canvas.getByRole("button", { name: "Hide deliveries" })).toBeInTheDocument();
  },
};

export const NewSecret: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: "Rotate signing secret" }))[0]!,
    );
    await expect(await screen.findByText("example-rotated-secret")).toBeInTheDocument();
  },
};

export const LoadFailed: Story = { args: { endpoints: undefined, isError: true } };
