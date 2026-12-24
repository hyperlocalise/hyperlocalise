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
import { randomUUID } from "node:crypto";

import { asc, eq, inArray } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { inboxListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-list.messages";
import { inboxNotificationsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications.messages";
import { appShellNavigationMessages } from "@/components/app-shell/app-shell-navigation.messages";
import { inboxBellMessages } from "@/components/app-shell/inbox-bell/inbox-bell.messages";
import { db, schema } from "@/lib/database/client";
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";

import { e2eUrl, organizationPath } from "../constants";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import type { Teammate } from "./job-template-fixture";
import { uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 60_000;
const SHOWN = { timeout: 30_000, interval: 250 };
/** Longer than the five minutes a digest waits before it mentions a notification. */
const OLD_NOTICE_AGE_MS = 10 * 60 * 1000;

/** Opens the Inbox, or the link to one notification that an email holds. */
export async function openInbox(page: Page, organizationSlug: string, notificationId?: string) {
  const path = notificationId ? `/inbox/notifications/${notificationId}` : "/inbox";
  await page.goto(e2eUrl(organizationPath(organizationSlug, path)), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await readFilters(page).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
}

/** The All, Unread and Read buttons above the list. */
export function readFilters(page: Page) {
  return page.getByRole("group", { name: uiText(inboxListMessages.filterReadAria), exact: true });
}

function notificationRows(page: Page) {
  // The open notification's panel can hold links with the same title, so only the list's rows.
  return page.locator('a[data-inbox-row^="notification:"]');
}

/** The row of the list about the query or task with this title. */
export function inboxRow(page: Page, title: string) {
  return notificationRows(page).filter({ hasText: title });
}

/** Shows what waits for the reader, or the other updates. The Inbox opens on the first if any do. */
export async function showInboxView(page: Page, view: "needsYou" | "other") {
  const pill = page.getByRole("radio", { name: uiText(inboxBellMessages[view]) });
  await pill.click();
  await vi.waitFor(async () => {
    expect(await pill.getAttribute("aria-checked")).toBe("true");
  }, SHOWN);
}

/** Waits until the view has one row for each of these titles, in this order, and no other. */
export async function expectInboxRows(page: Page, titles: readonly string[]) {
  await vi.waitFor(async () => {
    const rows = await notificationRows(page).allTextContents();
    expect(rows).toEqual(titles.map((title) => expect.stringContaining(title)));
  }, SHOWN);
}

/** Waits until exactly these of the listed rows are marked as unread. */
export async function expectUnreadRows(page: Page, titles: readonly string[]) {
  await vi.waitFor(async () => {
    // Read out only: the dot beside the row is a button of its own.
    const unread = page.getByText(uiText(inboxListMessages.unreadLabel), { exact: true });
    const rows = await notificationRows(page).filter({ has: unread }).allTextContents();
    expect(rows).toEqual(titles.map((title) => expect.stringContaining(title)));
  }, SHOWN);
}

/** Waits until the dot on the sidebar's Inbox item stands for this many. No dot for none. */
export async function expectUnreadBadge(page: Page, organizationSlug: string, count: number) {
  const badge = page
    .getByRole("listitem")
    .filter({ has: page.locator(`a[href$="/org/${organizationSlug}/inbox"]`) })
    .locator('[data-slot="sidebar-menu-badge"]');
  const shown = count === 0 ? [] : [uiText(appShellNavigationMessages.unreadBadge, { count })];
  await vi.waitFor(async () => {
    expect(await badge.allTextContents()).toEqual(shown);
  }, SHOWN);
}

/** Waits for the message that the notification in the address cannot be shown. */
export async function expectNotificationUnavailable(page: Page) {
  await page
    .getByRole("region", {
      name: uiText(inboxNotificationsMessages.notificationUnavailableTitle),
      exact: true,
    })
    .waitFor({ state: "visible", timeout: SHOWN.timeout });
}

export type InboxNotice = {
  id: string;
  type: string;
  /** What it is about. */
  title: string;
  read: boolean;
  emailed: boolean;
};

/** Everything saved for a person's Inbox, oldest first. */
export async function readInbox(userId: string): Promise<InboxNotice[]> {
  const rows = await db
    .select()
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.recipientUserId, userId))
    .orderBy(asc(schema.issueNotifications.createdAt));
  return rows.map(({ id, type, payload, readAt, emailedAt }) => ({
    id,
    type,
    title: payload.issueTitle,
    read: readAt !== null,
    emailed: emailedAt !== null,
  }));
}

/** The one notification a person has about the query or task with this title. */
export async function readNotice(userId: string, title: string) {
  const notices = (await readInbox(userId)).filter((notice) => notice.title === title);
  expect(notices).toHaveLength(1);
  return notices[0]!;
}

/** Makes notifications old enough for the digest. */
export async function ageNotices(notices: readonly Pick<InboxNotice, "id">[]) {
  await db
    .update(schema.issueNotifications)
    .set({ createdAt: new Date(Date.now() - OLD_NOTICE_AGE_MS) })
    .where(
      inArray(
        schema.issueNotifications.id,
        notices.map(({ id }) => id),
      ),
    );
}

export type SeededNotice = {
  title: string;
  type?: IssueNotificationType;
  /** How long ago it arrived. */
  ageMs: number;
} & ({ issueId: string } | { jobId: string });

/** Puts notifications straight into a person's Inbox, as old as each should be. */
export async function seedNotices(
  project: NativeProjectFixture,
  person: Pick<Teammate, "userId">,
  notices: readonly SeededNotice[],
) {
  const now = Date.now();
  await db.insert(schema.issueNotifications).values(
    notices.map(({ title, type = "comment", ageMs, ...subject }) => ({
      ...subject,
      organizationId: project.organizationId,
      projectId: project.projectId,
      recipientUserId: person.userId,
      type,
      dedupeKey: `e2e:${randomUUID()}`,
      payload: { issueTitle: title, projectId: project.projectId },
      createdAt: new Date(now - ageMs),
    })),
  );
}
