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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import type { NotionSource } from "@/lib/agents/workspace-automation-types";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { WorkspaceAutomationNotionSettings } from "./workspace-automation-notion-settings";

const PAGE = { id: "11111111-1111-4111-8111-111111111111", title: "Help center" };
const OTHER_PAGE = { id: "22222222-2222-4222-8222-222222222222", title: "Returns and refunds" };
const DATABASE = { id: "33333333-3333-4333-8333-333333333333", title: "Products" };

const pagesHandler = http.get("*/pipes/notion/pages", ({ request }) => {
  const database = new URL(request.url).searchParams.get("kind") === "database";
  return HttpResponse.json({
    pages: (database ? [DATABASE] : [PAGE, OTHER_PAGE]).map((page) => ({
      ...page,
      url: `https://www.notion.so/${page.id}`,
      lastEditedAt: new Date(Date.now() - 7_200_000).toISOString(),
    })),
    nextCursor: null,
  });
});

function NotionSettingsStory({
  connected = true,
  sources = [],
  errors = {},
}: {
  connected?: boolean;
  sources?: NotionSource[];
  errors?: WorkspaceAutomationFieldErrors;
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    notionEnabled: true,
    notionSources: sources,
  }));
  return (
    <WorkspaceAutomationNotionSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      notionConnected={connected}
      onChange={setForm}
    />
  );
}

const meta = {
  title: "App/Automations/Notion settings",
  component: NotionSettingsStory,
  parameters: {
    layout: "padded",
    msw: { handlers: [pagesHandler] },
    nextjs: { appDirectory: true },
  },
} satisfies Meta<typeof NotionSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: { errors: { notionSources: "Choose at least one Notion page or database." } },
};

export const Chosen: Story = {
  args: {
    sources: [
      { kind: "page", ...PAGE },
      { kind: "database", ...DATABASE },
    ],
  },
};

export const Choosing: Story = {
  args: { sources: [{ kind: "page", ...PAGE }] },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Choose pages or databases" }));
    await expect(await screen.findByRole("checkbox", { name: /Help center/ })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Databases" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Products/ }));
    await waitFor(() => expect(screen.getByText("2 chosen")).toBeVisible());
  },
};

export const NotConnected: Story = { args: { connected: false } };
