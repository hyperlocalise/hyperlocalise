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
import { expect, userEvent, waitFor, within } from "storybook/test";

import { CdnDestinationsPageContent } from "./cdn-destinations-page-content";
import { cdnDestinationsFixture } from "@/packages/workspace/connecting-storage/destinations.fixture";

const BASE = "*/v1/orgs/:organizationSlug/cdn-destinations";

function cdnHandlers({
  destinations = cdnDestinationsFixture,
  state = "loaded",
  inUse = false,
}: {
  destinations?: typeof cdnDestinationsFixture;
  state?: "loaded" | "loading" | "error";
  inUse?: boolean;
} = {}) {
  let saved = destinations;
  return [
    http.get(BASE, async () => {
      if (state === "loading") {
        await delay("infinite");
      }
      return state === "error"
        ? HttpResponse.json({ error: "internal_error" }, { status: 500 })
        : HttpResponse.json({ destinations: saved });
    }),
    http.post(BASE, () => {
      saved = [...saved, { ...cdnDestinationsFixture[0]!, id: crypto.randomUUID() }];
      return HttpResponse.json({ destination: saved.at(-1) }, { status: 201 });
    }),
    http.post(`${BASE}/:destinationId/test`, () =>
      HttpResponse.json({ destination: cdnDestinationsFixture[0] }),
    ),
    http.get(`${BASE}/:destinationId/usage`, () =>
      HttpResponse.json({ usage: { distributions: [], leftoverLocationCount: 0 } }),
    ),
    http.delete(`${BASE}/:destinationId`, ({ params }) => {
      if (inUse) {
        return HttpResponse.json(
          {
            error: "destination_in_use",
            message: "Move or revoke distributions that use this destination first.",
          },
          { status: 409 },
        );
      }
      saved = saved.filter((destination) => destination.id !== params.destinationId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

const meta = {
  title: "App/Settings/Storage and delivery",
  component: CdnDestinationsPageContent,
  args: { organizationSlug: "acme", canManage: true },
  parameters: {
    layout: "padded",
    msw: { handlers: cdnHandlers() },
    nextjs: { appDirectory: true },
  },
} satisfies Meta<typeof CdnDestinationsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Destinations: Story = {
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Customer CDN")).toBeVisible());
  },
};

export const AddDialog: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add destination" }));
    const body = within(document.body);
    await expect(await body.findByRole("button", { name: "Verify and connect" })).toBeDisabled();
  },
};

const openDestination = {
  nextjs: {
    appDirectory: true,
    navigation: { query: { destination: cdnDestinationsFixture[0]!.id } },
  },
};

export const Detail: Story = {
  parameters: openDestination,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test connection" }));
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Temporary object deleted")).toBeVisible());
  },
};

export const TestFailed: Story = {
  parameters: {
    ...openDestination,
    msw: {
      handlers: [
        http.post(`${BASE}/:destinationId/test`, () =>
          HttpResponse.json(
            {
              error: "destination_probe_failed",
              message: "Could not access the S3 bucket with these credentials.",
              details: { reason: "bucket_not_found" },
            },
            { status: 422 },
          ),
        ),
        ...cdnHandlers(),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test connection" }));
    const body = within(document.body);
    await body.findByRole("dialog", { name: "Connection test failed" });
    await expect(body.getByText(/There is no bucket with this name/)).toBeInTheDocument();
    await expect(body.getByRole("button", { name: "Try again" })).toBeEnabled();
  },
};

export const ReplaceCredentials: Story = {
  parameters: openDestination,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Replace credentials" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Access key ID"), "short");
    await userEvent.type(dialog.getByLabelText("Secret access key"), "example-secret-key");
    await userEvent.click(dialog.getByRole("button", { name: "Verify and replace" }));
    await waitFor(() => expect(dialog.getByLabelText("Access key ID")).toBeInvalid());
  },
};

const usedDistributions = [
  ["Mobile JSON", "Mobile app", 3],
  ["Storefront-checkout-and-returns-production-eu-west", "Webshop and customer account area", 41],
  ["Kiosk", "In-store", null],
].map(([name, projectName, sequence], index) => ({
  id: `dist_${index}`,
  name,
  projectId: `project_${index}`,
  projectName,
  revokedAt: null,
  lastReleaseSequence: sequence,
  lastReleasedAt: sequence === null ? null : "2026-12-01T09:00:00.000Z",
  publicHash: String(index).repeat(32),
  experimentNames: [],
}));

/** It can't be removed yet, so it says which distributions have to move first. */
export const StillInUse: Story = {
  parameters: {
    ...openDestination,
    msw: {
      handlers: [
        http.get(`${BASE}/:destinationId/usage`, () =>
          HttpResponse.json({
            usage: { distributions: usedDistributions, leftoverLocationCount: 0 },
          }),
        ),
        ...cdnHandlers({
          destinations: [{ ...cdnDestinationsFixture[0]!, activeDistributionCount: 3 }],
        }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "See what uses it" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await expect(await dialog.findByRole("link", { name: "Open Kiosk" })).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const RemoveRefused: Story = {
  parameters: { ...openDestination, msw: { handlers: cdnHandlers({ inUse: true }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Remove destination" }));
    const dialog = within(await within(document.body).findByRole("alertdialog"));
    const remove = dialog.getByRole("button", { name: "Remove destination" });
    await waitFor(() => expect(remove).toBeEnabled());
    await userEvent.click(remove);
    const refusal = await dialog.findByText(
      "Move or revoke distributions that use this destination first.",
    );
    await waitFor(() => expect(refusal).toBeVisible());
  },
};

export const Empty: Story = {
  parameters: { msw: { handlers: cdnHandlers({ destinations: [] }) } },
};

export const Loading: Story = {
  parameters: { msw: { handlers: cdnHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: cdnHandlers({ state: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Couldn't load storage destinations.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};
