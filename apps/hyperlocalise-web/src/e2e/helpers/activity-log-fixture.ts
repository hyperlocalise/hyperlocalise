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

import { and, asc, desc, eq, type SQL } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";
import type { MessageDescriptor } from "react-intl";

import { activityLogsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-logs-page-content.messages";
import type { ImplementedActivityEventType } from "@/lib/activity-log/activity-log-contract";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import type { PersonName } from "./emulator-identity";
import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";

const events = schema.organizationActivityEvents;

/** Time for a filter or another page of entries to load. */
export const LOADED = { timeout: 30_000, interval: 250 };

/** A name no other person in the stack has, so an entry's actor is certain. */
export function uniqueName(firstName: string): PersonName {
  return { firstName, lastName: `Log${randomUUID().slice(0, 6)}` };
}

/** The person's name as the activity log shows it. */
export function fullName({ firstName, lastName }: PersonName) {
  return `${firstName} ${lastName}`;
}

/** The workspace's stored events of one type, oldest first. */
export async function readActivityEvents(
  organizationId: string,
  eventType: ImplementedActivityEventType,
) {
  return db
    .select()
    .from(events)
    .where(and(eq(events.organizationId, organizationId), eq(events.eventType, eventType)))
    .orderBy(asc(events.createdAt), asc(events.id));
}

/** Waits until the worker has stored this many events of one type, and returns them. */
export async function waitForActivityEvents(
  organizationId: string,
  eventType: ImplementedActivityEventType,
  count: number,
) {
  return vi.waitFor(async () => {
    const stored = await readActivityEvents(organizationId, eventType);
    expect(stored).toHaveLength(count);
    return stored;
  }, BACKGROUND_WORK);
}

export type SeededEntry = {
  /** The target's name, which the entry shows. */
  name: string;
  actorUserId: string;
  /** A date, or SQL for a time with microseconds, which a JavaScript date cannot hold. */
  createdAt: Date | SQL;
  eventType?: "project_created" | "project_deleted";
};

/** Stores project events with chosen times, for a test that reads the log. */
export async function seedActivityEntries(organizationId: string, entries: readonly SeededEntry[]) {
  await db.insert(events).values(
    entries.map(({ name, actorUserId, createdAt, eventType = "project_created" }) => {
      const projectId = `project_${randomUUID()}`;
      return {
        organizationId,
        actorKind: "user" as const,
        actorUserId,
        eventType,
        targetKind: "project" as const,
        targetId: projectId,
        payload: { name, resourceId: projectId },
        createdAt,
      };
    }),
  );
}

/** The names of the stored project events, in the order the log must show them: newest first. */
export async function readEntryNames(organizationId: string) {
  const rows = await db
    .select({ payload: events.payload })
    .from(events)
    .where(and(eq(events.organizationId, organizationId), eq(events.targetKind, "project")))
    .orderBy(desc(events.createdAt), desc(events.id));
  return rows.map(({ payload }) => String(payload.name));
}

export function activityLogPath(organizationSlug: string) {
  return organizationPath(organizationSlug, "/settings/activity-logs");
}

/** Opens Settings → Activity logs. */
export async function openActivityLog(page: Page, organizationSlug: string) {
  await openPage(page, activityLogPath(organizationSlug), "page-activity-logs");
}

/** The sentence of an entry, such as "Ada Lovelace deleted a project · Website". */
export function entryText(actor: string, action: MessageDescriptor, target: string) {
  return uiText(activityLogsPageContentMessages.eventDescription, {
    actor,
    action: uiText(action),
    target: ` · ${target}`,
  });
}

function entryItems(page: Page) {
  return page.getByTestId("page-activity-logs").getByRole("listitem");
}

/** The entries with exactly this sentence. */
export function activityEntry(page: Page, text: string) {
  return entryItems(page).filter({ has: page.getByText(text, { exact: true }) });
}

/** The sentences of every entry on the page, from top to bottom. */
export async function shownEntries(page: Page) {
  const texts = await entryItems(page).getByRole("paragraph").allInnerTexts();
  return texts.map((text) => text.replace(/\s+/g, " ").trim());
}
