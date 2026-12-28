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
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { InboxList } from "@/packages/inbox/browsing-inbox/inbox-list";
import { DEFAULT_INBOX_LIST_FILTERS } from "@/packages/inbox/browsing-inbox/inbox-list-filters";
import { issueNotificationsFixture } from "@/packages/inbox/browsing-inbox/inbox-notifications.fixture";
import {
  conversationsFixture,
  currentUserFixture,
} from "@/packages/inbox/following-conversations/conversations.fixture";

import { InboxSavedViews } from "./inbox-saved-views";

const meta = {
  title: "App/Inbox/SavedViews",
  component: InboxSavedViews,
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div className="h-[32rem] w-full max-w-sm border border-border bg-background">
        <Story />
      </div>
    ),
  ],
  args: { organizationSlug: "acme", filters: DEFAULT_INBOX_LIST_FILTERS, onOpen: fn() },
} satisfies Meta<typeof InboxSavedViews>;

export default meta;
type Story = StoryObj<typeof meta>;

const savedView = {
  list: "inbox",
  projectId: null,
  description: "",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

/** The person's views sit above the filters they hold. */
export const Default: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/saved-views", () =>
          HttpResponse.json({
            savedViews: [
              {
                ...savedView,
                id: "view_urgent",
                name: "Urgent queries",
                icon: { type: "icon", name: "warning", color: "butter" },
                state: { priority: "P0", type: "queries" },
              },
              {
                ...savedView,
                id: "view_email",
                name: "Requests by email",
                icon: null,
                state: { type: "email_agent" },
              },
            ],
          }),
        ),
      ],
    },
  },
  render: function SavedViewsStory() {
    const [filters, setFilters] = useState(DEFAULT_INBOX_LIST_FILTERS);
    return (
      <InboxList
        conversations={conversationsFixture}
        currentUser={currentUserFixture}
        hasMoreNotifications={false}
        isError={false}
        isLoading={false}
        isLoadingMoreNotifications={false}
        notifications={issueNotificationsFixture}
        onLoadMoreNotifications={fn()}
        onSelectItem={fn()}
        selection={{ kind: "notification", id: issueNotificationsFixture[0]!.id }}
        unreadNotificationCount={2}
        filters={filters}
        onFiltersChange={setFilters}
        savedViews={
          <InboxSavedViews organizationSlug="acme" filters={filters} onOpen={setFilters} />
        }
      />
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Urgent queries" }));
    await expect(
      await canvas.findByRole("button", { name: "Urgent queries", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Source string needs context")).toBeInTheDocument();
    await expect(canvas.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Unread" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save as new view" }));
    // The list's own keys, such as 1 and j, stay letters in the name.
    const name = await canvas.findByRole("textbox", { name: "View name" });
    await userEvent.type(name, "Job 1");
    await expect(name).toHaveValue("Job 1");
    await expect(canvas.getByRole("radio", { name: /^Other/ })).toBeChecked();
  },
};
