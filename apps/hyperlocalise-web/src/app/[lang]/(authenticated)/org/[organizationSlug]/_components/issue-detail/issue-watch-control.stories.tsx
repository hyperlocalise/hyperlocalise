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
import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import {
  issueSheetIssuesFixture,
  issueSheetOrganizationSlug,
  issueSheetProjectId,
} from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import {
  issueDetailManySubscribersMswHandlers,
  issueSheetMswHandlers,
} from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";
import { IssueWatchControl } from "./issue-watch-control";
import { useIssueDetailQuery } from "./use-issue-detail-query";

const issueId = issueSheetIssuesFixture[0]!.id;

function CommentSectionPreview() {
  return (
    <div className="mt-4 rounded-lg border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-sm text-muted-foreground">
      Comment thread appears below the subscribe row.
    </div>
  );
}

/** Reads the subscription from the issue, as the query page does, so the button can change. */
function IssueWatchControlForIssue(props: ComponentProps<typeof IssueWatchControl>) {
  const issueQuery = useIssueDetailQuery(props);
  return <IssueWatchControl {...props} isWatching={issueQuery.data?.isWatching ?? false} />;
}

const meta = {
  title: "App/Queries/Subscribe Control",
  component: IssueWatchControl,
  decorators: [
    (Story) => (
      <div className="w-full max-w-2xl rounded-lg border border-border bg-background p-6">
        <Story />
        <CommentSectionPreview />
      </div>
    ),
  ],
  parameters: {
    layout: "centered",
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  args: {
    organizationSlug: issueSheetOrganizationSlug,
    projectId: issueSheetProjectId,
    issueId,
    disabled: false,
  },
} satisfies Meta<typeof IssueWatchControl>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Subscribed: Story = {
  args: {
    isWatching: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Unsubscribe" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
  },
};

export const NotSubscribed: Story = {
  args: {
    isWatching: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Subscribe" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
  },
};

export const ManySubscribers: Story = {
  args: {
    isWatching: true,
  },
  parameters: {
    msw: {
      handlers: issueDetailManySubscribersMswHandlers,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Unsubscribe" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Aiko Tanaka" })).toBeInTheDocument();
    await expect(await canvas.findByText("+2")).toBeInTheDocument();
  },
};

export const ToggleSubscription: Story = {
  render: (args) => <IssueWatchControlForIssue {...args} />,
  args: {
    isWatching: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = await canvas.findByRole("button", { name: "Unsubscribe" });
    await userEvent.click(button);
    await expect(await canvas.findByRole("button", { name: "Subscribe" })).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "Subscribe" }));
    await expect(await canvas.findByRole("button", { name: "Unsubscribe" })).toBeInTheDocument();
  },
};

export const Disabled: Story = {
  args: {
    isWatching: false,
    disabled: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Subscribe" })).toBeDisabled();
  },
};
