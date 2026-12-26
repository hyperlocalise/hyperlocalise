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
import { and, desc, eq, gte, or } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";

import { ContentfulManagementClient } from "./client";
import { loadContentfulConnectionWithToken } from "./contentful-connection-access";
import type { ContentfulWebhookEvent } from "./types";
import { isPublishFromHyperlocaliseWriteback } from "./webhook";

export async function recordContentfulWebhookEvent(input: {
  organizationId: string;
  connectionId: string;
  subscriptionId: string;
  event: ContentfulWebhookEvent;
}) {
  const [row] = await db
    .insert(schema.contentfulWebhookEvents)
    .values({
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      subscriptionId: input.subscriptionId,
      providerEventId: input.event.providerEventId,
      dedupeKey: input.event.dedupeKey,
      eventType: input.event.eventType,
      entryId: input.event.entryId,
      contentTypeId: input.event.contentTypeId,
      revision: input.event.revision,
      redactedPayload: input.event.redactedPayload,
      processingStatus: "pending",
    })
    .onConflictDoNothing({
      target: [
        schema.contentfulWebhookEvents.subscriptionId,
        schema.contentfulWebhookEvents.dedupeKey,
      ],
    })
    .returning();

  if (row) {
    return { event: row, inserted: true };
  }

  const [existing] = await db
    .select()
    .from(schema.contentfulWebhookEvents)
    .where(
      and(
        eq(schema.contentfulWebhookEvents.subscriptionId, input.subscriptionId),
        eq(schema.contentfulWebhookEvents.dedupeKey, input.event.dedupeKey),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error("contentful_webhook_event_record_failed");
  }

  return { event: existing, inserted: false };
}

type ContentfulWritebackSummary = {
  contentfulVersion?: number | null;
  localeValuesWritten?: number;
};

export async function isContentfulPublishFromRecentHyperlocaliseWriteback(input: {
  organizationId: string;
  connectionId: string;
  entryId: string;
  publishedVersion: number | null;
}) {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000);
  const recentRuns = await db
    .select({
      writebackSummary: schema.contentfulTranslationRuns.writebackSummary,
      completedAt: schema.contentfulTranslationRuns.completedAt,
    })
    .from(schema.contentfulTranslationRuns)
    .where(
      and(
        eq(schema.contentfulTranslationRuns.organizationId, input.organizationId),
        eq(schema.contentfulTranslationRuns.connectionId, input.connectionId),
        eq(schema.contentfulTranslationRuns.entryId, input.entryId),
        gte(schema.contentfulTranslationRuns.completedAt, cutoff),
        or(
          eq(schema.contentfulTranslationRuns.status, "succeeded"),
          eq(schema.contentfulTranslationRuns.status, "succeeded_with_warnings"),
        ),
      ),
    )
    .orderBy(desc(schema.contentfulTranslationRuns.completedAt))
    .limit(5);

  const writebacks = recentRuns.flatMap((run) => {
    const { contentfulVersion, localeValuesWritten = 0 } =
      run.writebackSummary as ContentfulWritebackSummary;
    return localeValuesWritten > 0 && typeof contentfulVersion === "number"
      ? [{ version: contentfulVersion, completedAt: run.completedAt }]
      : [];
  });
  if (writebacks.length === 0) {
    return false;
  }

  // Contentful's publish events carry a revision, not the version that a write gave the entry.
  const publishedVersion = input.publishedVersion ?? (await readPublishedVersion(input));
  return writebacks.some(({ version, completedAt }) =>
    isPublishFromHyperlocaliseWriteback({
      publishedVersion,
      writebackContentfulVersion: version,
      writebackCompletedAt: completedAt,
    }),
  );
}

async function readPublishedVersion(input: {
  organizationId: string;
  connectionId: string;
  entryId: string;
}): Promise<number | null> {
  const loaded = await loadContentfulConnectionWithToken(input);
  if (!loaded) {
    return null;
  }
  const entry = await new ContentfulManagementClient({
    accessToken: loaded.token,
    spaceId: loaded.connection.spaceId,
    environmentId: loaded.connection.environmentId,
  }).getEntry(input.entryId);
  return isErr(entry) ? null : (entry.value.sys.publishedVersion ?? null);
}

const CONTENTFUL_TRANSLATION_RUN_IN_PROGRESS_STATUSES = new Set(["queued", "running"]);

export function resolveAggregatedContentfulWebhookProcessingStatus(runStatuses: string[]) {
  if (runStatuses.length === 0) {
    return null;
  }
  if (runStatuses.some((status) => CONTENTFUL_TRANSLATION_RUN_IN_PROGRESS_STATUSES.has(status))) {
    return null;
  }
  if (runStatuses.some((status) => status === "failed")) {
    return "failed";
  }
  return "succeeded";
}

export async function markContentfulWebhookEventStatus(input: {
  eventId: string;
  organizationId: string;
  processingStatus: string;
  error?: Record<string, unknown> | null;
}) {
  await db
    .update(schema.contentfulWebhookEvents)
    .set({
      processingStatus: input.processingStatus,
      ...(input.error !== undefined ? { error: input.error } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.contentfulWebhookEvents.id, input.eventId),
        eq(schema.contentfulWebhookEvents.organizationId, input.organizationId),
      ),
    );
}

/**
 * Sets webhook event status only after every translation run for the event has
 * finished. Failed wins over succeeded when sibling automations disagree.
 */
export async function syncContentfulWebhookEventStatus(input: {
  eventId: string;
  organizationId: string;
  error?: Record<string, unknown> | null;
}) {
  const runs = await db
    .select({ status: schema.contentfulTranslationRuns.status })
    .from(schema.contentfulTranslationRuns)
    .where(
      and(
        eq(schema.contentfulTranslationRuns.webhookEventId, input.eventId),
        eq(schema.contentfulTranslationRuns.organizationId, input.organizationId),
      ),
    );

  const processingStatus = resolveAggregatedContentfulWebhookProcessingStatus(
    runs.map((run) => run.status),
  );
  if (!processingStatus) {
    return;
  }

  await markContentfulWebhookEventStatus({
    eventId: input.eventId,
    organizationId: input.organizationId,
    processingStatus,
    ...(processingStatus === "failed" && input.error !== undefined
      ? { error: input.error }
      : processingStatus === "succeeded"
        ? { error: null }
        : {}),
  });
}
