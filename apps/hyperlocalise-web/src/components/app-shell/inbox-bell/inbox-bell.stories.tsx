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

import { AppShellStoryFrame, AppShellStoryPlaceholder } from "../app-shell.stories.fixture";
import {
  AGENT,
  hoursFromNow,
  JONAS,
  MIA,
  update,
} from "@/packages/inbox/following-updates/inbox-updates.fixture";

import { inboxHandlers } from "./inbox-bell.fixture";

const DAY = [
  update("approval_requested", {
    title: "Publish the spring campaign",
    task: null,
    payload: { dueAt: hoursFromNow(6.5) },
    approval: { status: "pending" },
    hoursAgo: 1.5,
  }),
  update("approval_due_soon", {
    title: "Release notes 4.2 to all languages",
    task: null,
    payload: { dueAt: hoursFromNow(3) },
    approval: { status: "approved" },
    hoursAgo: 5,
    read: true,
  }),
  update("mentioned", {
    title: "checkout.summary.cta",
    answer: "[@Minh](mention:user:1) can “Place order” stay in English for the Japanese store?",
    task: null,
    translationCommentId: "comment_1",
    actor: MIA,
    hoursAgo: 0.4,
  }),
  update("source_changed", {
    title: "locales/checkout.json",
    task: null,
    payload: { stringCount: 12, targetLocales: ["fr-FR"] },
    hoursAgo: 1,
  }),
  update("job_declined", {
    title: "Proofread legal/terms.md",
    task: { isReaders: false, targetLocales: ["de-DE"] },
    payload: { declineReason: "I'm away until Monday, and legal texts are not my field." },
    actor: JONAS,
    hoursAgo: 2,
  }),
  update("query_answered", {
    title: "Is “Save” a verb here, or the name of the plan?",
    answer: "It's the verb. The button saves the draft and keeps the page open.",
    task: { title: "Proofread checkout.json" },
    actor: AGENT,
    hoursAgo: 3,
  }),
  update("job_due_soon", {
    title: "Review onboarding.json",
    task: { dueAt: hoursFromNow(5.5), targetLocales: ["ja-JP", "ko-KR"] },
    hoursAgo: 3,
  }),
  update("job_late", {
    title: "Post-edit help/returns.md",
    task: { isReaders: false, targetLocales: ["fr-FR"], dueAt: hoursFromNow(-30) },
    actor: JONAS,
    hoursAgo: 6,
  }),
  update("job_failed", {
    title: "Translate emails/welcome.html",
    task: { isReaders: false, status: "failed", targetLocales: ["ja-JP", "ko-KR", "th-TH"] },
    hoursAgo: 2,
  }),
  update("job_due_changed", {
    title: "Proofread pricing.json",
    task: { dueAt: hoursFromNow(70), targetLocales: ["de-DE"] },
    payload: { previousDueAt: hoursFromNow(120) },
    actor: MIA,
    hoursAgo: 1,
  }),
  update("job_marked_urgent", {
    title: "Proofread the spring sale strings",
    task: { targetLocales: ["fr-FR"] },
    payload: { urgentFiles: [{ id: "file-1", path: "locales/en/checkout.json" }] },
    actor: MIA,
    hoursAgo: 1,
  }),
  update("job_unclaimed", {
    title: "Post-edit help-center.md",
    task: { isReaders: false, targetLocales: ["fr-FR", "fr-CA", "fr-BE"] },
    hoursAgo: 5,
  }),
  update("comment", {
    title: "Checkout CTA tone feels off",
    answer: "Added a screenshot from the checkout flow.",
    task: null,
    actor: MIA,
    hoursAgo: 6,
  }),
  update("comment_resolved", {
    title: "checkout.summary.total",
    answer: "Does the total include tax?",
    task: null,
    translationCommentId: "comment_2",
    actor: MIA,
    hoursAgo: 7,
    read: true,
  }),
  update("qa_errors_increased", {
    title: "Acme Website",
    task: null,
    payload: { errorsChange: 12 },
    hoursAgo: 8,
  }),
  update("glossary_proposal_approved", {
    title: "Place order",
    task: null,
    payload: { glossaryName: "Acme product terms", proposalCount: 3 },
    hoursAgo: 9,
    read: true,
  }),
  update("assigned", {
    title: "What does {count} stand for in this string?",
    task: null,
    actor: JONAS,
    hoursAgo: 12,
    read: true,
  }),
  update("job_overdue", {
    title: "Review pricing.json",
    task: { dueAt: hoursFromNow(-27), targetLocales: ["ja-JP"] },
    hoursAgo: 27,
    read: true,
  }),
  update("status_changed", {
    title: "Glossary term mismatch",
    task: null,
    actor: MIA,
    hoursAgo: 30,
    read: true,
  }),
  update("job_completed", {
    title: "Post-edit release notes 4.2",
    task: { status: "succeeded", targetLocales: ["de-DE", "fr-FR"] },
    hoursAgo: 31,
    read: true,
  }),
];

const meta = {
  title: "App Shell/Inbox Bell/Member",
  component: AppShellStoryFrame,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/overview" } },
    msw: { handlers: inboxHandlers(DAY) },
  },
  args: { children: <AppShellStoryPlaceholder /> },
} satisfies Meta<typeof AppShellStoryFrame>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"];

async function openInbox(canvas: Canvas, name: string) {
  await userEvent.click(await canvas.findByRole("button", { name }));
  return within(await screen.findByRole("dialog", { name: "Inbox" }));
}

/** A manager's day. The pill "Needs you" opens first, and "Other" has a dot while something is unread. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 13 unread");
    await expect(await inbox.findByRole("radio", { name: "Needs you 10" })).toBeChecked();
    const rows = inbox.getAllByRole("listitem");
    await expect(rows.map((row) => within(row).getByRole("link").textContent)).toEqual([
      "Review pricing.json",
      "Proofread the spring sale strings",
      "locales/checkout.json",
      "Publish the spring campaign",
      "Post-edit help/returns.md",
      "Translate emails/welcome.html",
      "Proofread legal/terms.md",
      "Post-edit help-center.md",
      "Review onboarding.json",
      "checkout.summary.cta",
    ]);
    await expect(rows[2]).toHaveTextContent(
      "Source text changed on 12 approved strings · 🇫🇷French (France)",
    );
    await expect(rows[3]).toHaveTextContent("Waits for your approval, 6 hours left");
    await expect(rows[4]).toHaveTextContent("Jonas Weber is late by 1 day · 🇫🇷French (France)");
    await expect(rows[5]).toHaveTextContent("Failed: open it to see why");
    await expect(rows[6]).toHaveTextContent("Jonas Weber declined this job · 🇩🇪German (Germany)");
    await expect(rows[6]).toHaveTextContent("I'm away until Monday");
    await expect(rows[9]).toHaveTextContent("@Minh can “Place order” stay in English");
    await expect(within(rows[9]!).getByRole("link")).toHaveAttribute(
      "href",
      "/org/acme/inbox/notifications/mentioned-checkout.summary.cta",
    );
  },
};

/** The rest: answers and comments, then news. */
export const Other: Story = {
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 13 unread");
    await userEvent.click(await inbox.findByRole("radio", { name: "Other unread" }));
    const replies = within(inbox.getByRole("region", { name: "Replies and comments" }));
    await expect(replies.getAllByRole("listitem")).toHaveLength(3);
    await expect(replies.getByText("Mia Tanaka resolved the comments")).toBeInTheDocument();
    const news = within(inbox.getByRole("region", { name: "Updates" }));
    await expect(news.getByText(/^Now due .+, was .+/)).toBeInTheDocument();
    await waitFor(() => expect(news.getByText("12 more QA errors")).toBeVisible());
    await expect(news.getByText("3 terms approved").parentElement).toHaveTextContent(
      "Acme product terms",
    );
  },
};

/** A mention that was just read stays where it is until the panel closes. */
export const ReadInPlace: Story = {
  parameters: { msw: { handlers: inboxHandlers(DAY) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 13 unread");
    const mention = () =>
      inbox.getByRole("link", { name: "checkout.summary.cta" }).closest("li") as HTMLElement;
    await inbox.findByRole("link", { name: "checkout.summary.cta" });
    await userEvent.click(within(mention()).getByRole("button", { name: "Mark as read" }));
    await canvas.findByRole("button", { name: "Inbox, 12 unread", hidden: true });
    await expect(mention()).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    const again = await openInbox(canvas, "Inbox, 12 unread");
    await expect(await again.findByRole("radio", { name: "Needs you 9" })).toBeChecked();
  },
};

/** Proposed terms wait. The row asks until it is read, and the button opens the review queue. */
export const TermsWaiting: Story = {
  parameters: {
    msw: {
      handlers: inboxHandlers([
        update("glossary_proposals_waiting", {
          title: "Acme product terms",
          task: null,
          glossaryId: "glossary_1",
          payload: { proposalCount: 4 },
          hoursAgo: 0.5,
        }),
        ...DAY.slice(2),
      ]),
    },
  },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 13 unread");
    const row = (await inbox.findByRole("link", { name: "Acme product terms" })).closest("li")!;
    await expect(row).toHaveTextContent("4 proposed terms wait for your review");
    await expect(within(row).getByText("Review").closest("a")).toHaveAttribute(
      "href",
      "/org/acme/glossaries/glossary_1?tab=proposals",
    );
  },
};

/** A workflow that runs by itself failed. It asks until it is read, and the button opens the run. */
export const RunFailed: Story = {
  parameters: {
    msw: {
      handlers: inboxHandlers([
        update("run_failed", {
          title: "Nightly Contentful sync",
          task: null,
          payload: { visualWorkflowId: "workflow_1", runId: "run_1" },
          hoursAgo: 0.5,
        }),
        ...DAY.slice(2),
      ]),
    },
  },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 13 unread");
    const row = (await inbox.findByRole("link", { name: "Nightly Contentful sync" })).closest(
      "li",
    )!;
    await expect(row).toHaveTextContent("The latest run failed");
    await expect(within(row).getByText("Open run").closest("a")).toHaveAttribute(
      "href",
      "/org/acme/automations/visual-workflows/workflow_1?run=run_1",
    );
  },
};

/** No work waits, so "Other" opens. */
export const NothingUrgent: Story = {
  parameters: { msw: { handlers: inboxHandlers(DAY.slice(12, 16)) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 2 unread");
    await expect(await inbox.findByRole("radio", { name: "Other unread" })).toBeChecked();
    await userEvent.click(inbox.getByRole("radio", { name: "Needs you" }));
    await expect(inbox.getByText("Nothing needs you right now")).toBeInTheDocument();
  },
};

export const Nothing: Story = {
  parameters: { msw: { handlers: inboxHandlers([]) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox");
    await expect(await inbox.findByText("No updates yet")).toBeInTheDocument();
    await expect(inbox.getByRole("link", { name: "Open Inbox" })).toBeInTheDocument();
  },
};

export const LoadFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:slug/*", () =>
          HttpResponse.json({ error: "internal_error" }, { status: 500 }),
        ),
      ],
    },
  },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox");
    await expect(await inbox.findByText("Couldn't load your updates.")).toBeInTheDocument();
  },
};

/** News for who runs the workspace: due dates of projects, AI credit, and what stopped working. */
export const WorkspaceUpdates: Story = {
  parameters: {
    msw: {
      handlers: inboxHandlers([
        update("project_due_soon", {
          title: "Spring launch website",
          task: null,
          projectId: "project_spring",
          payload: { dueAt: hoursFromNow(50), openJobCount: 12 },
          hoursAgo: 0.5,
        }),
        update("project_overdue", {
          title: "Help center",
          task: null,
          projectId: "project_help",
          payload: { dueAt: hoursFromNow(-51), openJobCount: 3 },
          hoursAgo: 1.5,
        }),
        update("ai_credit_used_up", { title: "Acme", task: null, hoursAgo: 2 }),
        update("auto_topup_failed", { title: "Acme Asia", task: null, hoursAgo: 2.2 }),
        update("plan_change_requested", {
          title: "Acme Europe",
          task: null,
          payload: { planFeatureId: "seats" },
          hoursAgo: 2.5,
        }),
        update("webhook_stopped", { title: "Release notes to Slack", task: null, hoursAgo: 3 }),
        update("content_sync_failed", {
          title: "Marketing site",
          task: null,
          projectId: "project_1",
          payload: { contentSyncId: "sync_1", syncProvider: "contentful" },
          hoursAgo: 4,
        }),
        ...DAY.slice(2),
        update("ai_credit_low", { title: "Acme Labs", task: null, hoursAgo: 20 }),
      ]),
    },
  },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 20 unread");
    const row = async (name: string) =>
      (await inbox.findByRole("link", { name })).closest("li") as HTMLElement;
    await expect(await row("Spring launch website")).toHaveTextContent(
      "Project due in 2 days, 12 jobs open",
    );
    await expect(await row("Help center")).toHaveTextContent(
      "Project overdue by 2 days, 3 jobs open",
    );
    for (const [name, action, href] of [
      ["Acme", "Open billing", "/org/acme/settings/billing#plan-usage"],
      ["Acme Asia", "Open billing", "/org/acme/settings/billing#plan-usage"],
      ["Acme Europe", "Change plan", "/org/acme/settings/billing#available-plans"],
      ["Release notes to Slack", "Open webhooks", "/org/acme/settings/webhooks"],
      ["Marketing site", "Open sync", "/org/acme/projects/project_1/sync/sync_1"],
      ["Help center", "Open project", "/org/acme/projects/project_help"],
    ] as const) {
      await expect(
        within(await row(name))
          .getByText(action)
          .closest("a"),
      ).toHaveAttribute("href", href);
    }
  },
};
