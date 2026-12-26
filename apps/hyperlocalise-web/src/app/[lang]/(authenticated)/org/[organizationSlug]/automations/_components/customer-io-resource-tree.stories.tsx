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
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";

import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import {
  CustomerIoResourceTree,
  toggleCustomerIoTreeActionSelection,
  toggleCustomerIoTreeSelection,
} from "./customer-io-resource-tree";

const BASE_URL = "*/v1/orgs/:organizationSlug/customer-io";

const actionsHandler = http.get(`${BASE_URL}/actions`, () =>
  HttpResponse.json({
    actions: [
      { id: "96", name: "Opening", type: "email", language: "", updatedAt: null },
      { id: "97", name: "Nudge", type: "push", language: "", updatedAt: null },
      { id: "98", name: "Opening", type: "email", language: "fr", updatedAt: null },
    ],
  }),
);

const loadedHandlers = [
  actionsHandler,
  http.get(`${BASE_URL}/broadcasts`, () =>
    HttpResponse.json({ broadcasts: [{ id: "3", name: "Launch", updatedAt: null }] }),
  ),
  http.get(`${BASE_URL}/campaigns`, () =>
    HttpResponse.json({ campaigns: [{ id: "7", name: "Onboarding", updatedAt: null }] }),
  ),
  http.get(`${BASE_URL}/newsletters`, () => HttpResponse.json({ newsletters: [] })),
  http.get(`${BASE_URL}/transactional`, () =>
    HttpResponse.json({ transactionalMessages: [{ id: "5", name: "Receipt", updatedAt: null }] }),
  ),
];

function CustomerIoResourceTreeStory({
  connected = true,
  disabled,
}: {
  connected?: boolean;
  disabled?: boolean;
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    customerIoCampaignIds: ["7"],
  }));
  return (
    <div className="max-w-xl p-6">
      <CustomerIoResourceTree
        organizationSlug="acme"
        enabled={connected}
        connected={connected}
        disabled={disabled}
        selection={{
          broadcast: form.customerIoBroadcastIds,
          campaign: form.customerIoCampaignIds,
          newsletter: form.customerIoNewsletterIds,
          transactional: form.customerIoTransactionalMessageIds,
        }}
        actionSelection={{
          broadcast: form.customerIoBroadcastActions,
          campaign: form.customerIoCampaignActions,
          newsletter: form.customerIoNewsletterActions,
          transactional: form.customerIoTransactionalMessageActions,
        }}
        onToggle={(kind, id) =>
          setForm((current) => toggleCustomerIoTreeSelection(current, kind, id))
        }
        onToggleAction={(kind, resourceId, actionId, visibleActionIds) =>
          setForm((current) =>
            toggleCustomerIoTreeActionSelection(
              current,
              kind,
              resourceId,
              actionId,
              visibleActionIds,
            ),
          )
        }
      />
    </div>
  );
}

const meta = {
  title: "App/Automations/Customer.io content",
  component: CustomerIoResourceTreeStory,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: loadedHandlers },
  },
} satisfies Meta<typeof CustomerIoResourceTreeStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Campaigns" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Expand Onboarding" }));
    const nudge = await canvas.findByRole("checkbox", { name: "Select Nudge" });
    await expect(nudge).toBeChecked();
    await userEvent.click(nudge);
    await expect(nudge).not.toBeChecked();
    await waitFor(() => expect(canvas.getByText("1 translated variant hidden.")).toBeVisible());
  },
};

export const Empty: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Newsletters" }));
    await waitFor(async () => expect(await canvas.findByText("None yet.")).toBeVisible());
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Campaigns" }));
    await expect(
      await canvas.findByRole("checkbox", { name: "Select Onboarding" }),
    ).toHaveAttribute("aria-disabled", "true");
  },
};

export const NotConnected: Story = {
  args: { connected: false },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Campaigns" }));
    await waitFor(async () =>
      expect(await canvas.findByRole("checkbox", { name: "Select 7" })).toBeVisible(),
    );
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`${BASE_URL}/:list`, async () => {
          await delay("infinite");
          return HttpResponse.json({});
        }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Campaigns" }));
  },
};

export const LoadFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`${BASE_URL}/:list`, () =>
          HttpResponse.json(
            { error: "customer_io_temporarily_unavailable", message: "Down" },
            { status: 503 },
          ),
        ),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Expand Campaigns" }));
  },
};
