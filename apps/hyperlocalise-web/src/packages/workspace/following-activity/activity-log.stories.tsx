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
import { expect, fn, within } from "storybook/test";

import { PlanHistoryNotice } from "@/components/ui/plan-limit";
import { askAdminFixture, changePlanFixture } from "@/components/ui/plan-limit.fixture";

import { ActivityLog, ALL_ACTIVITY, type ActivityLogPage } from "./activity-log";

const page: ActivityLogPage = {
  activityLogs: [
    {
      id: "log_1",
      actor: { credentialId: null, displayName: "Mina Chen", kind: "user", userId: "user_001" },
      createdAt: "2026-11-04T00:30:00.000Z",
      eventType: "project_created",
      payload: {},
      target: { displayName: "Mobile app", href: "#project", kind: "project" },
    },
    {
      id: "log_2",
      actor: {
        credentialId: "key_1",
        credentialName: "CI sync",
        displayName: "CI sync",
        keyPrefix: "hl_live_4f2a",
        kind: "api_key",
        userId: null,
      },
      createdAt: "2026-11-03T22:10:00.000Z",
      eventType: "file_uploaded",
      payload: { projectId: "project_1" },
      target: { displayName: "locales/en.json", href: "#file", kind: "file" },
    },
  ],
  actors: [],
};

const meta = {
  title: "Packages/Workspace/Following activity/Activity log",
  component: ActivityLog,
  args: {
    pages: [page],
    filters: ALL_ACTIVITY,
    links: { renderTarget: (href, props) => <a href={href} {...props} /> },
    isLoading: false,
    loadFailed: false,
    hasMore: true,
    isLoadingMore: false,
    loadMoreFailed: false,
    onFiltersChange: fn(),
    onRetry: fn(),
    onLoadMore: fn(),
  },
} satisfies Meta<typeof ActivityLog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("menuitem", { name: /^Actor/ }));
    await userEvent.click(
      await body.findByRole("menuitemradio", { name: /CI sync \(hl_live_4f2a\)/ }),
    );
    await expect(args.onFiltersChange).toHaveBeenCalledWith({
      ...ALL_ACTIVITY,
      actor: "api_key:key_1",
    });
    await userEvent.keyboard("{Escape}{Escape}");
    await userEvent.click(canvas.getByRole("button", { name: /^Show( \d+)? more$/ }));
    await expect(args.onLoadMore).toHaveBeenCalled();
  },
};

export const Empty: Story = { args: { pages: [], hasMore: false } };

/** What was loaded before stays. */
export const LoadMoreFailed: Story = { args: { loadMoreFailed: true } };

export const LoadFailed: Story = { args: { pages: [], hasMore: false, loadFailed: true } };

const limitedPage: ActivityLogPage = { ...page, historyDays: 7, olderHidden: true };

/** The end of the log on a plan that shows a week. */
export const LimitedByPlan: Story = {
  args: {
    pages: [limitedPage],
    hasMore: false,
    olderNotice: <PlanHistoryNotice days={7} wayOut={changePlanFixture} />,
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText("Your plan shows the last 7 days of activity")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Change plan/ })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("menuitem", { name: /^(Time|Date|Range|When)/ }));
    await expect(await body.findByRole("menuitemradio", { name: /7 days/ })).toBeVisible();
    await expect(body.queryByRole("menuitemradio", { name: /30 days/ })).toBeNull();
    await userEvent.keyboard("{Escape}{Escape}");
  },
};

/** Nothing happened in the days that the plan shows, for someone who can't change the plan. */
export const OnlyOlderActivity: Story = {
  args: {
    pages: [{ activityLogs: [], actors: [], historyDays: 7, olderHidden: true }],
    hasMore: false,
    olderNotice: <PlanHistoryNotice days={7} wayOut={askAdminFixture({ onAsk: fn() })} />,
  },
};
