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
import { expect, fn } from "storybook/test";

import { relatedJobNotifications } from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import {
  createInboxIssueNotification,
  glossaryProposalsWaitingFixture,
  guidelineSourceFailedNotificationFixture,
  issueNotificationsFixture,
  runFailedNotificationFixture,
  sourceChangedNotificationFixture,
  taskNotificationsFixture,
  workspaceUpdateFixtures,
} from "@/packages/inbox/browsing-inbox/inbox-notifications.fixture";

import { GlossaryProposalPanel } from "./glossary-proposal-panel";
import { GlossaryReviewPanel } from "./glossary-review-panel";
import { GuidelineSourceFailedPanel } from "./guideline-source-failed-panel";
import { JobUpdatePanel } from "./job-update-panel";
import { NotificationUnavailablePanel } from "./notification-unavailable-panel";
import { QaUpdatePanel } from "./qa-update-panel";
import { RunFailedPanel } from "./run-failed-panel";
import { SourceChangedPanel } from "./source-changed-panel";
import { CommentPanel } from "./comment-panel";
import { isWorkspaceUpdate, WorkspaceUpdatePanel } from "./workspace-update-panel";

const meta = {
  title: "Packages/Inbox/Reading updates/Update panels",
  component: JobUpdatePanel,
  parameters: { layout: "padded" },
  args: {
    notification: taskNotificationsFixture[0]!,
    related: relatedJobNotifications(taskNotificationsFixture, taskNotificationsFixture[0]!),
    jobKindLabel: "Translation",
    link: <a href="/task" />,
  },
} satisfies Meta<typeof JobUpdatePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A task with everything that happened to it before. */
export const Task: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Post-edit page-1-0-1.json" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link")).toHaveAttribute("href", "/task");
    await expect(canvas.getAllByRole("listitem")).toHaveLength(4);
  },
};

export const SourceChanged: Story = {
  render: () => (
    <SourceChangedPanel
      notification={sourceChangedNotificationFixture}
      link={<a href="/strings" />}
    />
  ),
};

export const StringComment: Story = {
  render: () => (
    <CommentPanel
      notification={issueNotificationsFixture[1]!}
      link={<a href="/string" />}
      summary="Mina Chen mentioned you in a comment"
    />
  ),
};

export const JobComment: Story = {
  render: () => (
    <CommentPanel
      notification={createInboxIssueNotification({
        type: "comment",
        issueId: null,
        jobId: "job_1",
        payload: {
          issueTitle: "Post-edit checkout.json",
          commentExcerpt: "Keep “Checkout” in English, the button is a brand name.",
        },
      })}
      link={<a href="/job" />}
      summary="Mina Chen commented on Post-edit checkout.json"
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open job" })).toHaveAttribute("href", "/job");
  },
};

export const TermsWaiting: Story = {
  render: () => (
    <GlossaryReviewPanel
      notification={glossaryProposalsWaitingFixture}
      link={<a href="/glossary" />}
    />
  ),
};

/** The reason a manager picked, and their note. */
export const TermRejected: Story = {
  render: () => (
    <GlossaryProposalPanel
      notification={createInboxIssueNotification({
        type: "glossary_proposal_rejected",
        payload: {
          issueTitle: "checkout",
          glossaryName: "Acme product terms",
          reasonCode: "wrong_meaning",
          reviewNote: "This means a shop.",
          targetLocale: "de-DE",
        },
      })}
      link={<a href="/glossary" />}
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("This means a shop.")).toBeInTheDocument();
  },
};

export const RunFailed: Story = {
  render: () => (
    <RunFailedPanel notification={runFailedNotificationFixture} link={<a href="/run" />} />
  ),
};

export const GuidelineSourceFailed: Story = {
  render: () => (
    <GuidelineSourceFailedPanel
      notification={guidelineSourceFailedNotificationFixture}
      problem="The page is in the trash in Notion."
      link={<a href="/guideline" />}
    />
  ),
};

export const MoreQaErrors: Story = {
  render: () => (
    <QaUpdatePanel
      notification={createInboxIssueNotification({
        type: "qa_errors_increased",
        issueId: null,
        actor: null,
        payload: { issueTitle: "Website", errorsChange: 4, errorCount: 12 },
      })}
      link={<a href="/qa" />}
    />
  ),
};

function workspacePanel(kind: keyof typeof workspaceUpdateFixtures, reason?: string) {
  const notification = workspaceUpdateFixtures[kind];
  if (!isWorkspaceUpdate(notification)) throw new Error("Not an update of this panel");
  return (
    <WorkspaceUpdatePanel notification={notification} reason={reason} link={<a href="/fix" />} />
  );
}

/** A project with open jobs is due within three days. */
export const ProjectDueSoon: Story = {
  render: () => workspacePanel("projectDueSoon"),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("12 jobs are still open.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Open project" })).toBeVisible();
  },
};

export const ProjectOverdue: Story = {
  render: () => workspacePanel("projectOverdue"),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Overdue, /)).toBeVisible();
  },
};

export const AiCreditLow: Story = { render: () => workspacePanel("aiCreditLow") };

export const AiCreditUsedUp: Story = { render: () => workspacePanel("aiCreditUsedUp") };

export const AutoTopupFailed: Story = {
  render: () =>
    workspacePanel("autoTopupFailed", "The card was declined when more AI credit was bought."),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^The card was declined/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Open billing" })).toBeVisible();
  },
};

export const PlanRequested: Story = {
  render: () => workspacePanel("planRequested"),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Lena Fischer asks for more seats")).toBeVisible();
    await expect(canvas.getByText("5 of 5 seats used on Starter")).toBeVisible();
  },
};

export const WebhookStopped: Story = { render: () => workspacePanel("webhookStopped") };

export const ContentSyncFailed: Story = {
  render: () => workspacePanel("contentSyncFailed", "Bitbucket needs to be reconnected."),
};

/** It is gone, or its reader can no longer open what it is about. */
export const Unavailable: Story = { render: () => <NotificationUnavailablePanel /> };

export const LoadFailed: Story = { render: () => <NotificationUnavailablePanel onRetry={fn()} /> };
