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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { WEBHOOK_EVENTS } from "./webhook-events";
import type { WebhookEndpoint } from "./webhooks";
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

type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"];

/** Picks something from the menu of the first endpoint. */
async function pickFromMenu(canvas: Canvas, name: string) {
  const [menu] = await canvas.findAllByRole("button", { name: /^Actions for / });
  await userEvent.click(menu!);
  await userEvent.click(await screen.findByRole("menuitem", { name }));
}

export const Default: Story = {};

/** Long addresses and names, every change listed, and one that stopped by itself. */
export const WorstCase: Story = {
  args: {
    projects: [
      {
        id: "proj_web",
        name: "Northwind Traders international storefront and checkout, all markets",
      },
    ],
    endpoints: [
      {
        ...webhookEndpointsFixture[0]!,
        url: "https://hooks.northwind-translations.example.com/hyperlocalise/production/webhooks/incoming?team=localisation",
        description:
          "Tells the release bot and the vendor portal about every string that is ready to ship",
        previousSecretExpiresAt: "2026-12-16T09:00:00.000Z",
        eventTypes: Object.keys(WEBHOOK_EVENTS) as WebhookEndpoint["eventTypes"],
      },
      ...webhookEndpointsFixture.slice(1),
    ],
  },
};

/** The address answered with an error, so the reason shows and its deliveries open. */
export const TestFails: Story = {
  play: async ({ canvas }) => {
    await pickFromMenu(canvas, "Send test");
    await expect(await canvas.findByRole("alert")).toHaveTextContent("http_500");
    await expect(canvas.getByRole("button", { name: "Send again" })).toBeInTheDocument();
  },
};

export const NewSecret: Story = {
  play: async ({ canvas }) => {
    await pickFromMenu(canvas, "Rotate signing secret");
    const question = within(await screen.findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: "Rotate signing secret" }));
    await expect(await screen.findByText("example-rotated-secret")).toBeInTheDocument();
  },
};

export const LoadFailed: Story = { args: { endpoints: undefined, isError: true } };
