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
import { expect, screen, userEvent, within } from "storybook/test";

import { VendorShellClient } from "./vendor-shell-client";

const HOUR_MS = 60 * 60 * 1000;

function update(
  id: string,
  type: string,
  payload: Record<string, unknown>,
  hoursAgo: number,
  read = false,
) {
  const createdAt = new Date(Date.now() - hoursAgo * HOUR_MS).toISOString();
  return {
    id,
    projectId: "project_1",
    jobId: "job_1",
    type,
    payload,
    readAt: read ? createdAt : null,
    createdAt,
  };
}

const notifications = [
  update(
    "answered",
    "query_answered",
    {
      issueTitle: "Is “Save” a verb here, or the name of the plan?",
      commentExcerpt:
        "It's the verb. The button saves the draft and keeps the page open, so please don't translate it as “store” or “rescue”.",
      translationKeyId: "key_1",
      targetLocale: "fr-FR",
    },
    1,
  ),
  update("sent-back", "sent_back", { issueTitle: "checkout.summary.cta" }, 2),
  update("due-soon", "job_due_soon", { issueTitle: "Proofread onboarding.json" }, 4),
  update(
    "answered-by-agent",
    "query_answered",
    {
      issueTitle: "What does {count} stand for in this string?",
      commentExcerpt:
        "The number of seats left on the plan. It is shown on the billing page, next to the upgrade button.",
      translationKeyId: "key_2",
      targetLocale: "fr-FR",
    },
    7,
  ),
  update("opened", "job_opened", { issueTitle: "Proofread release notes 4.2" }, 22, true),
  update("assigned", "job_assigned", { issueTitle: "Post-edit help-center.md" }, 26, true),
  update("available", "job_available", { issueTitle: "Proofread emails/welcome.json" }, 49, true),
  update("overdue", "job_overdue", { issueTitle: "Proofread pricing.json" }, 73, true),
  update("cancelled", "job_cancelled", { issueTitle: "Post-edit legal/terms.md" }, 121, true),
];

const meta = {
  title: "App Shell/Vendor Task Updates",
  component: VendorShellClient,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/my-jobs" } },
    msw: {
      handlers: [
        http.get("*/v1/orgs/:slug/notifications", () =>
          HttpResponse.json({ notifications, total: notifications.length }),
        ),
        http.get("*/v1/orgs/:slug/notification-preferences", () =>
          HttpResponse.json({ preferences: { emailEnabled: true, emailFormat: "immediate" } }),
        ),
      ],
    },
  },
  args: {
    activeOrganization: { name: "Acme Localization", slug: "acme" },
    isOnlyWorkspace: true,
    user: { id: "user_vera", name: "Vera Vendor", email: "vera@example.com" },
    children: null,
  },
} satisfies Meta<typeof VendorShellClient>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A working week of updates. An answered query shows the query, that it was answered, and the start of the answer. */
export const QueryAnswered: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Task updates, 4 unread" }));
    const menu = within(await screen.findByRole("menu"));
    const item = await menu.findByRole("menuitem", { name: /Is “Save” a verb here/ });
    await expect(item).toHaveTextContent("Your query was answered");
    await expect(item).toHaveTextContent(/It's the verb/);
  },
};
