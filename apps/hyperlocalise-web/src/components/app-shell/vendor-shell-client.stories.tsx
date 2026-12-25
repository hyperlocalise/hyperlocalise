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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { PageShell } from "@/components/ui/page-shell";
import { PageHeader } from "@/components/ui/page-header";

import { VendorShellClient } from "./vendor-shell-client";

const meta = {
  title: "App Shell/Vendor shell",
  component: VendorShellClient,
  parameters: {
    layout: "fullscreen",
    msw: {
      handlers: [
        http.get("*/v1/orgs/*/inbox/notifications*", () =>
          HttpResponse.json({ notifications: [], unreadCount: 0 }),
        ),
      ],
    },
    nextjs: {
      appDirectory: true,
      navigation: { pathname: "/org/acme/my-jobs" },
    },
  },
  args: {
    activeOrganization: { name: "Acme Localization", slug: "acme" },
    isOnlyWorkspace: true,
    isVendorManager: true,
    user: { id: "user_vendor", name: "Dana Lee", email: "dana@example.com" },
    children: (
      <PageShell>
        <PageHeader title="My Jobs" titleVisibility="visible" />
      </PageShell>
    ),
  },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof VendorShellClient>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What the manager of a vendor team sees. Other vendors don't have "My Team". */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "My Jobs", current: "page" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "My Team" })).toBeVisible();
  },
};

/** Folded to icons, each named by its tooltip. */
export const Narrow: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Collapse Sidebar" })[0]!);
    await waitFor(() => expect(canvas.queryByText("Acme Localization")).not.toBeVisible());
    await userEvent.hover(canvas.getByRole("link", { name: "My Team" }));
    await expect(await screen.findByRole("tooltip")).toHaveTextContent("My Team");
  },
};

/** Vendors have no bottom bar, so their account menu opens the list. */
export const WhatsNew: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Open account menu/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "What's new" }));
    const list = await screen.findByRole("dialog", { name: "What's new" });
    // Their tasks are the only page they can open.
    for (const link of within(list).getAllByRole("link", { description: "Open My Jobs" })) {
      await expect(link).toHaveAttribute("href", "/org/acme/my-jobs");
    }
  },
};
