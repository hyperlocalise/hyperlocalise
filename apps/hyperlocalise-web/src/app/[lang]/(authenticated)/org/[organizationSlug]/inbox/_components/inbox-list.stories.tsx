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
import { expect, fn, userEvent, within } from "storybook/test";

import {
  conversationsFixture,
  currentUserFixture,
  issueNotificationsFixture,
  taskNotificationsFixture,
} from "./inbox.fixture";
import { InboxList } from "./inbox-list";

const meta = {
  title: "App/Inbox/List",
  component: InboxList,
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
  args: {
    conversations: conversationsFixture,
    currentUser: currentUserFixture,
    itemHref: (item) => `/inbox/${item.kind}/${item.id}`,
    isLoading: false,
    isError: false,
    hasMoreNotifications: false,
    isLoadingMoreNotifications: false,
    notifications: [],
    onLoadMoreNotifications: fn(),
    onMarkAllRead: fn(),
    onSelectItem: fn(),
    selection: { kind: "conversation", id: conversationsFixture[0].id },
    unreadNotificationCount: 0,
  },
} satisfies Meta<typeof InboxList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "All" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Unread" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Read" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Filter by type:/ })).toBeInTheDocument();
    await expect(canvas.getByText("Translate homepage hero copy")).toBeInTheDocument();
    await expect(canvas.getByText("Email: Q3 release notes")).toBeInTheDocument();
  },
};

export const WithIssueNotifications: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Source string needs context").length).toBeGreaterThan(0);
    await expect(
      canvas.getByText("Otto Klein assigned you to Source string needs context"),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Mark all as read" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("radio", { name: "Needs you 1" }));
    await expect(canvas.getByText("Checkout CTA tone feels off")).toBeInTheDocument();
    await expect(canvas.getByText("Can you review the CTA wording?")).toBeInTheDocument();
  },
};

export const TaskNotifications: Story = {
  args: {
    conversations: [],
    notifications: taskNotificationsFixture,
    unreadNotificationCount: 3,
    selection: { kind: "notification", id: "notification_task_ja_review" },
  },
  play: async ({ canvas }) => {
    // Late tasks have a view of their own.
    await userEvent.click(canvas.getByRole("radio", { name: "Needs you 2" }));
    await expect(canvas.getAllByRole("link")).toHaveLength(2);
    // The German task's four notifications collapse into one row.
    await expect(canvas.getByText("3 earlier updates")).toBeInTheDocument();
    // The locale moves from the title into a chip.
    await expect(canvas.getAllByText("Post-edit page-1-0-1.json")).toHaveLength(2);
    await expect(canvas.getByText(/de-DE/)).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Mark as read" })).toHaveLength(2);
    await userEvent.click(canvas.getByRole("radio", { name: "Other unread" }));
    await expect(canvas.getByRole("link", { name: /checkout/ })).toBeInTheDocument();
  },
};

/** 1 and 2 switch the view, and j and k move inside it. */
export const Keyboard: Story = {
  args: { notifications: taskNotificationsFixture, unreadNotificationCount: 3 },
  play: async ({ canvas }) => {
    await userEvent.keyboard("1");
    await expect(canvas.getByRole("radio", { name: "Needs you 2" })).toBeChecked();
    await userEvent.keyboard("2");
    await expect(canvas.getByRole("radio", { name: /^Other/ })).toBeChecked();
  },
};

export const IssueNotificationsOnly: Story = {
  args: {
    conversations: [],
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
    await expect(
      canvas.getByText("Added a screenshot from the checkout flow."),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText("Otto Klein changed status of Glossary term mismatch"),
    ).toBeInTheDocument();
  },
};

export const MarkAllRead: Story = {
  args: {
    conversations: [],
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas, args }) => {
    const markAllRead = await canvas.findByRole("button", { name: "Mark all as read" });
    await userEvent.click(markAllRead);
    await expect(args.onMarkAllRead).toHaveBeenCalled();
  },
};

export const LoadMoreNotifications: Story = {
  args: {
    conversations: [],
    notifications: issueNotificationsFixture,
    hasMoreNotifications: true,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas, args }) => {
    const loadMore = await canvas.findByRole("button", { name: "Load more" });
    await userEvent.click(loadMore);
    await expect(args.onLoadMoreNotifications).toHaveBeenCalled();
  },
};

export const Loading: Story = {
  args: {
    conversations: [],
    isLoading: true,
  },
};

export const Empty: Story = {
  args: {
    conversations: [],
    selection: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No conversations or notifications yet.")).toBeInTheDocument();
  },
};

export const NewRequest: Story = {
  args: {
    selection: { kind: "new" },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("New Request")).toBeInTheDocument();
    await expect(canvas.getByText("Start a localisation request")).toBeInTheDocument();
    await expect(canvas.getByText("Translate homepage hero copy")).toBeInTheDocument();
  },
};

export const Error: Story = {
  args: {
    conversations: [],
    isError: true,
    selection: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Unable to load inbox.")).toBeInTheDocument();
  },
};

export const FilterUnread: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Unread" }));
    await expect(canvas.getByText("Source string needs context")).toBeInTheDocument();
    await expect(canvas.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Glossary term mismatch")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("radio", { name: "Needs you 1" }));
    await expect(canvas.getByText("Checkout CTA tone feels off")).toBeInTheDocument();
  },
};

export const FilterRead: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "conversation", id: conversationsFixture[0].id },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Read" }));
    await expect(canvas.getByText("Translate homepage hero copy")).toBeInTheDocument();
    await expect(canvas.getByText("Glossary term mismatch")).toBeInTheDocument();
    await expect(canvas.queryByText("Checkout CTA tone feels off")).not.toBeInTheDocument();
  },
};

export const FilterTypeEmail: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "conversation", id: conversationsFixture[1].id },
  },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter by type:/ }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Email" }));
    await expect(canvas.getByText("Email: Q3 release notes")).toBeInTheDocument();
    await expect(canvas.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Checkout CTA tone feels off")).not.toBeInTheDocument();
  },
};

export const FilterPriorityP0: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter by priority:/ }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "P0" }));
    await expect(canvas.getByText("Source string needs context")).toBeInTheDocument();
    await expect(canvas.queryByText("Checkout CTA tone feels off")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Translate homepage hero copy")).not.toBeInTheDocument();
  },
};

export const FilterNoPriority: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "notification", id: issueNotificationsFixture[0].id },
  },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Filter by priority:/ }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "No priority" }));
    await expect(canvas.getByText("Source string needs context")).toBeInTheDocument();
    await expect(canvas.queryByText("Checkout CTA tone feels off")).not.toBeInTheDocument();
  },
};

export const FilterEmptyState: Story = {
  args: {
    notifications: issueNotificationsFixture,
    unreadNotificationCount: 2,
    selection: { kind: "conversation", id: conversationsFixture[0].id },
  },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Unread" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Filter by type:/ }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Email" }));
    await userEvent.keyboard("{Escape}");
    await expect(canvas.getByText("No inbox items match these filters.")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Clear filters" }));
    await expect(canvas.getByText("Translate homepage hero copy")).toBeInTheDocument();
  },
};

export const FilterEmptyWithMore: Story = {
  args: {
    conversations: [],
    notifications: issueNotificationsFixture.filter((notification) => notification.readAt),
    hasMoreNotifications: true,
    unreadNotificationCount: 2,
    selection: null,
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Unread" }));
    await expect(canvas.getByText("No matching inbox items on this page.")).toBeInTheDocument();
    const loadMore = await canvas.findByRole("button", { name: "Load more" });
    await userEvent.click(loadMore);
    await expect(args.onLoadMoreNotifications).toHaveBeenCalled();
  },
};
