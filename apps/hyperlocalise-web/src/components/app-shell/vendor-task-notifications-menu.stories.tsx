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

import type { VendorNotification } from "./vendor-inbox-updates";
import { VendorShellClient } from "./vendor-shell-client";

const HOUR_MS = 60 * 60 * 1000;
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();

const MIA = { userId: "user_mia", displayName: "Mia Tanaka", avatarUrl: null };
const JONAS = { userId: "user_jonas", displayName: "Jonas Weber", avatarUrl: null };
const AGENT = { userId: "", displayName: "Hyperlocalise", avatarUrl: null, kind: "agent" as const };

type Update = Partial<Omit<VendorNotification, "task" | "payload">> & {
  title: string;
  answer?: string;
  task?: Partial<NonNullable<VendorNotification["task"]>>;
  hoursAgo: number;
  read?: boolean;
};

function update(
  type: string,
  { title, answer, task, hoursAgo, read = false, ...rest }: Update,
): VendorNotification {
  const createdAt = hoursFromNow(-hoursAgo);
  return {
    id: `${type}-${title}`,
    projectId: "project_1",
    jobId: `job-${task?.title ?? title}`,
    type,
    payload: {
      issueTitle: title,
      commentExcerpt: answer,
      translationKeyId: "key_1",
      targetLocale: "fr-FR",
    },
    task: {
      title: type.startsWith("job_") ? title : null,
      status: "waiting_for_review",
      dueAt: null,
      targetLocales: ["fr-FR"],
      isReaders: true,
      ...task,
    },
    readAt: read ? createdAt : null,
    createdAt,
    ...rest,
  };
}

const WEEK = [
  update("query_answered", {
    title: "Is “Save” a verb here, or the name of the plan?",
    answer:
      "It's the verb. The button saves the draft and keeps the page open, so please don't translate it as “store” or “rescue”.",
    task: { title: "Proofread checkout.json" },
    actor: MIA,
    hoursAgo: 1,
  }),
  update("sent_back", {
    title: "checkout.summary.cta",
    answer: "Too long for the button. Please keep it under 18 characters.",
    task: { title: "Proofread checkout.json" },
    actor: JONAS,
    needsFix: true,
    hoursAgo: 2,
  }),
  update("job_due_soon", {
    title: "Proofread onboarding.json",
    task: { dueAt: hoursFromNow(3.5) },
    hoursAgo: 4,
  }),
  update("query_answered", {
    title: "What does {count} stand for in this string?",
    answer:
      "The number of seats left on the plan. It is shown on the billing page, next to the upgrade button.",
    task: { title: "Post-edit billing.json" },
    actor: AGENT,
    hoursAgo: 7,
  }),
  update("job_opened", { title: "Proofread release notes 4.2", hoursAgo: 22, read: true }),
  update("job_assigned", {
    title: "Post-edit help-center.md",
    task: { targetLocales: ["fr-FR", "fr-CA", "fr-BE"] },
    actor: JONAS,
    hoursAgo: 26,
    read: true,
  }),
  update("job_overdue", {
    title: "Proofread pricing.json",
    task: { dueAt: hoursFromNow(-27) },
    hoursAgo: 27,
    read: true,
  }),
  update("job_due_soon", {
    title: "Post-edit emails/welcome.json",
    task: { status: "succeeded", dueAt: hoursFromNow(-40) },
    hoursAgo: 49,
    read: true,
  }),
  update("sent_back", {
    title: "pricing.plans.team.description",
    answer: "“Équipe” instead of “Team”, as in the glossary.",
    task: { title: "Proofread pricing.json" },
    actor: MIA,
    needsFix: false,
    hoursAgo: 73,
    read: true,
  }),
  update("job_cancelled", {
    title: "Post-edit legal/terms.md",
    task: { status: "cancelled" },
    hoursAgo: 121,
    read: true,
  }),
];

/** Answers like go-svc. What a story marks as read stays read until it is shown again. */
function inboxHandlers(initial: readonly VendorNotification[]) {
  let notifications = [...initial];
  const read = (isRead: (id: string) => boolean) => {
    const readAt = new Date().toISOString();
    notifications = notifications.map((item) => (isRead(item.id) ? { ...item, readAt } : item));
  };
  return [
    http.get("*/v1/orgs/:slug/notifications", () =>
      HttpResponse.json({ notifications, total: notifications.length }),
    ),
    http.post("*/v1/orgs/:slug/notifications/read-all", () => {
      read(() => true);
      return HttpResponse.json({ markedCount: notifications.length });
    }),
    http.post("*/v1/orgs/:slug/notifications/:id/read", ({ params }) => {
      read((id) => id === params.id);
      return HttpResponse.json({ notification: { id: params.id } });
    }),
    http.get("*/v1/orgs/:slug/notification-preferences", () =>
      HttpResponse.json({ preferences: { emailEnabled: true, emailFormat: "immediate" } }),
    ),
  ];
}

const meta = {
  title: "App Shell/Vendor Inbox",
  component: VendorShellClient,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/my-jobs" } },
    msw: { handlers: inboxHandlers(WEEK) },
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
type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"];

async function openInbox(canvas: Canvas, name: string) {
  await userEvent.click(await canvas.findByRole("button", { name }));
  return within(await screen.findByRole("dialog", { name: "Inbox" }));
}

/** A working week. What waits for the vendor comes first, whenever it came in. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 4 unread");
    const needsYou = within(await inbox.findByRole("region", { name: "Needs you" }));
    const rows = needsYou.getAllByRole("listitem");
    await expect(rows.map((row) => within(row).getByRole("link").textContent)).toEqual([
      "Proofread pricing.json",
      "checkout.summary.cta",
      "Proofread onboarding.json",
    ]);
    await expect(rows[0]).toHaveTextContent("Overdue by 1 day · fr-FR");
    await expect(rows[1]).toHaveTextContent("Jonas Weber sent this back · Proofread checkout.json");
    await expect(rows[1]).toHaveTextContent("Too long for the button");
    await expect(rows[2]).toHaveTextContent("Due in 3 hours");
    await expect(within(rows[1]!).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringContaining("/strings?segment=key_1"),
    );

    const answers = within(inbox.getByRole("region", { name: "Answers to your queries" }));
    await waitFor(() => expect(answers.getByText(/It's the verb/)).toBeVisible());
    await expect(answers.getByText("Mia Tanaka answered")).toBeVisible();
  },
};

/** The dot marks one update read where it is, and the count on the bell follows. */
export const MarkingAsRead: Story = {
  parameters: { msw: { handlers: inboxHandlers(WEEK) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 4 unread");
    const [dot] = await inbox.findAllByRole("button", { name: "Mark as read" });
    await userEvent.click(dot!);
    await canvas.findByRole("button", { name: "Inbox, 3 unread", hidden: true });
    await expect(dot).toHaveFocus();
    await userEvent.click(inbox.getByRole("button", { name: "Mark all read" }));
    await canvas.findByRole("button", { name: "Inbox", hidden: true });
    await expect(inbox.getAllByRole("listitem")).toHaveLength(WEEK.length);
  },
};

const BROKEN_PICTURE = "data:image/png;base64,broken";

/** Names, languages and dates at their longest, their shortest and missing. */
const WORST_CASE = [
  update("job_overdue", {
    title:
      "Proofread 2026-Q4_Marketing-Website_Relaunch_Enterprise-Pricing-Comparison_final-v12_reviewed(3).json",
    task: {
      dueAt: hoursFromNow(-24 * 412),
      targetLocales: ["zh-Hant-HK", "sr-Latn-RS", "fr-FR", "de-DE", "ja-JP", "th-TH", "vi-VN"],
    },
    hoursAgo: 24 * 412,
  }),
  update("sent_back", {
    title:
      "marketing.landing_page.enterprise.pricing_comparison_table.rows.single_sign_on.tooltip.description_long",
    answer:
      "https://northwind-industries-holdings.example.com/brand/guidelines/2026/tone-of-voice/buttons-and-calls-to-action#maximum-length-of-labels-on-mobile-devices",
    task: {
      title:
        "Proofread 2026-Q4_Marketing-Website_Relaunch_Enterprise-Pricing-Comparison_final-v12_reviewed(3).json",
    },
    actor: {
      userId: "user_aleksandra",
      displayName: "Aleksandra Maria Wiśniewska-Kowalczyk",
      avatarUrl: BROKEN_PICTURE,
    },
    needsFix: true,
    hoursAgo: 24 * 400,
  }),
  update("sent_back", {
    title: "ok",
    answer: "?",
    actor: {
      userId: "4b1f0c1e-9a53-4d5e-8f0b-6f7a2c9d1e55",
      displayName: "4b1f0c1e-9a53-4d5e-8f0b-6f7a2c9d1e55",
    },
    needsFix: true,
    hoursAgo: 0,
  }),
  update("job_due_soon", {
    title: "Post-edit FAQ",
    task: { dueAt: hoursFromNow(0.01), targetLocales: [] },
    hoursAgo: 1,
  }),
  update("query_answered", {
    title:
      "In {count, plural, one {# seat} other {# seats}} left on <b>{plan}</b>, does “left” mean remaining, or people who have already left the plan? In Vietnamese these are two different words, and the screenshot only shows the empty state, so I can't tell which of them it is",
    answer:
      "Còn lại, không phải đã rời đi. <b>Đừng</b> dịch {plan} — ทีมงานจะแสดงชื่อแผนโดยอัตโนมัติ และไม่ต้องแปล 🙏",
    actor: { userId: "user_jo", displayName: "Jo" },
    hoursAgo: 2,
  }),
  update("query_answered", {
    title: "هل كلمة «حفظ» هنا فعل أم اسم الخطة؟",
    answer: "فعل.",
    actor: AGENT,
    task: { status: "succeeded" },
    hoursAgo: 3,
  }),
  update("job_due_soon", { title: "Proofread undated.json", hoursAgo: 5 }),
  update("job_assigned", { title: "", actor: MIA, hoursAgo: 6 }),
  update("job_available", { title: "Proofread emails", hoursAgo: 8 }),
];

/** What breaks a layout: long names without spaces, one letter names, no name, no date, no title. */
export const WorstCase: Story = {
  parameters: { msw: { handlers: inboxHandlers(WORST_CASE) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 9 unread");
    const rows = await inbox.findAllByRole("listitem");
    await expect(rows).toHaveLength(WORST_CASE.length);
    await expect(rows[0]).toHaveTextContent("zh-Hant-HK, sr-Latn-RS +5");
    // Someone without a name is not called by their id.
    await expect(rows[2]).toHaveTextContent("Sent back to you");
    await expect(inbox.getByRole("link", { name: "Your task" })).toBeInTheDocument();
    const panel = await screen.findByRole("dialog", { name: "Inbox" });
    for (const row of rows) {
      const { left, right } = panel.getBoundingClientRect();
      for (const part of row.querySelectorAll("*")) {
        const box = part.getBoundingClientRect();
        await expect(box.left).toBeGreaterThanOrEqual(left);
        await expect(box.right).toBeLessThanOrEqual(right);
      }
    }
  },
};

/** The most the Inbox loads: 50 updates, all of them unread. */
export const Fifty: Story = {
  parameters: {
    msw: {
      handlers: inboxHandlers(
        Array.from({ length: 50 }, (_, index) =>
          update(index % 5 === 0 ? "query_answered" : "job_assigned", {
            title: `Proofread chapter-${index + 1}.json`,
            hoursAgo: index,
          }),
        ),
      ),
    },
  },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 50 unread");
    await expect(await inbox.findAllByRole("listitem")).toHaveLength(50);
  },
};

export const One: Story = {
  parameters: { msw: { handlers: inboxHandlers(WEEK.slice(0, 1)) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox, 1 unread");
    await expect(await inbox.findAllByRole("region")).toHaveLength(1);
  },
};

export const Nothing: Story = {
  parameters: { msw: { handlers: inboxHandlers([]) } },
  play: async ({ canvas }) => {
    const inbox = await openInbox(canvas, "Inbox");
    await expect(await inbox.findByText("No updates about your tasks yet")).toBeInTheDocument();
  },
};

/** Neither the updates nor the email setting load. An empty Inbox would be wrong news. */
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
    await expect(await inbox.findByText("Could not load your updates.")).toBeInTheDocument();
    await expect(inbox.queryByText("No updates about your tasks yet")).not.toBeInTheDocument();
  },
};
