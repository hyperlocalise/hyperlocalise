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
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, within, waitFor } from "storybook/test";

import { WebhooksSettingsPageContent } from "./webhooks-page-content";
import {
  webhookDeliveriesFixture,
  webhookEndpointsFixture,
} from "@/packages/workspace/sending-webhooks/webhooks.fixture";

const BASE = "*/v1/orgs/:organizationSlug/webhook-endpoints";

function webhookHandlers({
  endpoints = webhookEndpointsFixture,
  state = "loaded",
  createError,
}: {
  endpoints?: typeof webhookEndpointsFixture;
  state?: "loaded" | "loading" | "error";
  createError?: { error: string; message: string };
} = {}) {
  return [
    http.get("/api/orgs/:organizationSlug/projects", () =>
      HttpResponse.json({ projects: [{ id: "proj_web", name: "Website" }] }),
    ),
    http.get(BASE, async () => {
      if (state === "loading") {
        await delay("infinite");
      }
      return state === "error"
        ? HttpResponse.json({ error: "internal_error" }, { status: 500 })
        : HttpResponse.json({ webhookEndpoints: endpoints });
    }),
    http.post(BASE, () =>
      createError
        ? HttpResponse.json(createError, { status: 400 })
        : HttpResponse.json(
            { webhookEndpoint: webhookEndpointsFixture[0], secret: "example-signing-secret" },
            { status: 201 },
          ),
    ),
    http.patch(`${BASE}/:endpointId`, () =>
      HttpResponse.json({ webhookEndpoint: webhookEndpointsFixture[0] }),
    ),
    http.delete(`${BASE}/:endpointId`, () => new HttpResponse(null, { status: 204 })),
    http.post(`${BASE}/:endpointId/rotate-secret`, () =>
      HttpResponse.json({
        secret: "example-rotated-secret",
        previousSecretExpiresAt: "2026-12-16T09:00:00.000Z",
      }),
    ),
    http.get(`${BASE}/:endpointId/deliveries`, () =>
      HttpResponse.json({ webhookDeliveries: webhookDeliveriesFixture }),
    ),
    http.post(`${BASE}/:endpointId/deliveries/:deliveryId/redeliver`, () =>
      HttpResponse.json({ webhookDelivery: webhookDeliveriesFixture[0] }, { status: 202 }),
    ),
    // Sending a test event still runs in the web app.
    http.post("/api/orgs/:organizationSlug/webhook-endpoints/:endpointId/test", () =>
      HttpResponse.json({ webhookDelivery: webhookDeliveriesFixture[1] }),
    ),
  ];
}

const meta = {
  title: "App/Settings/Webhooks",
  component: WebhooksSettingsPageContent,
  args: { organizationSlug: "acme" },
  parameters: { layout: "padded", msw: { handlers: webhookHandlers() } },
} satisfies Meta<typeof WebhooksSettingsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"];

/** Picks something from the menu of the first endpoint. */
async function pickFromMenu(canvas: Canvas, name: string) {
  const [menu] = await canvas.findAllByRole("button", { name: /^Actions for / });
  await userEvent.click(menu!);
  await userEvent.click(await within(document.body).findByRole("menuitem", { name }));
}

export const Endpoints: Story = {
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(webhookEndpointsFixture[0]!.url)).toBeVisible(),
    );
  },
};

export const RecentDeliveries: Story = {
  play: async ({ canvas }) => {
    const [show] = await canvas.findAllByRole("button", { name: /^Recent deliveries to / });
    await userEvent.click(show!);
    await waitFor(async () =>
      expect(await canvas.findByRole("button", { name: "Send again" })).toBeVisible(),
    );
  },
};

export const DeleteEndpoint: Story = {
  play: async ({ canvas }) => {
    await pickFromMenu(canvas, "Delete endpoint");
    const dialog = await within(document.body).findByRole("alertdialog", {
      name: "Delete this endpoint?",
    });
    await expect(within(dialog).getByText(webhookEndpointsFixture[0]!.url)).toBeInTheDocument();
  },
};

export const SecretRotated: Story = {
  play: async ({ canvas }) => {
    await pickFromMenu(canvas, "Rotate signing secret");
    const question = within(await within(document.body).findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: "Rotate signing secret" }));
    await expect(
      await within(document.body).findByText("example-rotated-secret"),
    ).toBeInTheDocument();
  },
};

/** A failure shows in the row of the endpoint it is about. */
export const TestNotDelivered: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("/api/orgs/:organizationSlug/webhook-endpoints/:endpointId/test", () =>
          HttpResponse.json({ webhookDelivery: webhookDeliveriesFixture[0] }),
        ),
        ...webhookHandlers(),
      ],
    },
  },
  play: async ({ canvas }) => {
    await pickFromMenu(canvas, "Send test");
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't deliver the test event",
    );
  },
};

export const CreateRefused: Story = {
  parameters: {
    msw: {
      handlers: webhookHandlers({
        createError: {
          error: "webhook_url_invalid",
          message: "Use an HTTPS URL on a public host.",
        },
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add endpoint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Endpoint URL"), "https://127.0.0.1/in");
    await userEvent.click(dialog.getByRole("button", { name: "Add endpoint" }));
    await expect(dialog.getByLabelText("Endpoint URL")).toHaveValue("https://127.0.0.1/in");
  },
};

/** Some job changes, some content changes and one project. */
export const CreateFilled: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add endpoint" }));
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    await userEvent.type(
      dialog.getByLabelText("Endpoint URL"),
      "https://hooks.northwind-translations.example.com/hyperlocalise/production/webhooks",
    );
    await userEvent.type(dialog.getByLabelText("Description"), "Tells the release bot");
    const pick = async (field: RegExp, ...names: string[]) => {
      await userEvent.click(dialog.getByRole("button", { name: field }));
      for (const name of names) {
        await userEvent.click(await body.findByRole("option", { name }));
      }
      await userEvent.keyboard("{Escape}");
    };
    await userEvent.click(dialog.getByRole("button", { name: /^Project:/ }));
    await userEvent.click(await body.findByRole("option", { name: "Website" }));
    await pick(/^Job changes:/, "Job created", "Due date changed");
    await pick(
      /^Content changes:/,
      "Source file uploaded",
      "Translation approved",
      "File fully translated in a language",
    );
    await expect(dialog.getByRole("button", { name: /^Content changes: Source/ })).toBeEnabled();
  },
};

export const CreateIncomplete: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add endpoint" }));
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: /^Job changes:/ }));
    await userEvent.click(await body.findByRole("option", { name: /^Clear/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add endpoint" }));
    await expect(dialog.getByText("Enter the address of the endpoint.")).toBeInTheDocument();
    await expect(
      dialog.getByText("Choose at least one job or content change."),
    ).toBeInTheDocument();
  },
};

export const Empty: Story = {
  parameters: { msw: { handlers: webhookHandlers({ endpoints: [] }) } },
};

export const Loading: Story = {
  parameters: { msw: { handlers: webhookHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: webhookHandlers({ state: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Couldn't load webhook endpoints.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};
