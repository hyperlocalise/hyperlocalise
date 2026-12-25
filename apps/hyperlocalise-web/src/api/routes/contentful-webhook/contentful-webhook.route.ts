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
import { Hono } from "hono";
import { validator } from "hono/validator";

import { badRequestResponse, unauthorizedResponse } from "@/api/response.schema";
import { dispatchWorkspaceAutomationsForContentfulWebhook } from "@/lib/agents/workspace-automation-dispatcher";
import { getContentfulWebhookSubscription } from "@/lib/contentful/connections";
import {
  isContentfulPublishFromRecentHyperlocaliseWriteback,
  recordContentfulWebhookEvent,
} from "@/lib/contentful/events";
import {
  parseContentfulWebhookPayload,
  readContentfulWebhookSecret,
  shouldDispatchContentfulWebhookEvent,
  verifyContentfulWebhookSecret,
} from "@/lib/contentful/webhook";
import { db, schema } from "@/lib/database/client";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { startContentfulPublishContentSyncs } from "@/lib/projects/content-sync/project-content-sync";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";
import { createProjectContentSyncQueue } from "@/workflows/adapters";
import { eq } from "drizzle-orm";

import { contentfulWebhookSubscriptionParamSchema } from "../contentful-connection/contentful-connection.schema";

const validateWebhookParams = validator("param", (value, c) => {
  const parsed = contentfulWebhookSubscriptionParamSchema.safeParse(value);
  if (!parsed.success) {
    return badRequestResponse(c, "invalid_contentful_webhook_subscription");
  }
  return parsed.data;
});

const logger = createLogger("contentful-webhook");

export function createContentfulWebhookRoutes(
  options: { projectContentSyncQueue?: ProjectContentSyncQueue } = {},
) {
  return new Hono().post("/:subscriptionId", validateWebhookParams, async (c) => {
    const { subscriptionId } = c.req.valid("param");
    const subscription = await getContentfulWebhookSubscription({ subscriptionId });
    if (
      !subscription ||
      !subscription.connection.enabled ||
      subscription.subscription.status !== "active"
    ) {
      logger.info(
        {
          subscriptionId,
          subscriptionFound: Boolean(subscription),
          connectionEnabled: subscription?.connection.enabled ?? null,
          subscriptionStatus: subscription?.subscription.status ?? null,
        },
        "contentful webhook ignored because subscription is unavailable",
      );
      return c.json({ ok: true, ignored: true }, 202);
    }

    const providedSecret = readContentfulWebhookSecret(c.req.raw.headers);
    if (
      !verifyContentfulWebhookSecret({
        providedSecret,
        expectedSecretHash: subscription.subscription.secretHash,
      })
    ) {
      return unauthorizedResponse(c, "invalid_contentful_webhook_secret");
    }

    const body = await c.req.json().catch(() => null);
    if (!body) {
      logger.warn(
        {
          subscriptionId: subscription.subscription.id,
          organizationId: subscription.subscription.organizationId,
        },
        "contentful webhook rejected invalid payload",
      );
      return badRequestResponse(c, "invalid_contentful_webhook_payload");
    }

    const parsedEvent = parseContentfulWebhookPayload({
      body,
      headers: c.req.raw.headers,
    });
    if (!shouldDispatchContentfulWebhookEvent(parsedEvent)) {
      logger.info(
        {
          subscriptionId: subscription.subscription.id,
          organizationId: subscription.subscription.organizationId,
          eventType: parsedEvent.eventType,
          hasEntryId: Boolean(parsedEvent.entryId),
          hasContentTypeId: Boolean(parsedEvent.contentTypeId),
        },
        "contentful webhook ignored unsupported event type",
      );
      return c.json(
        {
          ok: true,
          ignored: true,
          eventType: parsedEvent.eventType,
        },
        202,
      );
    }

    // Before the loop guard: the text of an entry that only an automation wrote to may be new to a
    // project. A sync never publishes, so it can't start itself.
    try {
      const { started } = await startContentfulPublishContentSyncs({
        organizationId: subscription.subscription.organizationId,
        connectionId: subscription.subscription.connectionId,
        contentTypeId: parsedEvent.contentTypeId,
        queue: options.projectContentSyncQueue ?? createProjectContentSyncQueue(),
      });
      logger.info(
        { subscriptionId: subscription.subscription.id, started },
        "contentful publish started project content syncs",
      );
    } catch (error) {
      // The automations below still get the event.
      logger.error(
        { subscriptionId: subscription.subscription.id, err: serializeErrorForLog(error) },
        "contentful publish could not start project content syncs",
      );
    }

    if (
      parsedEvent.entryId &&
      (await isContentfulPublishFromRecentHyperlocaliseWriteback({
        organizationId: subscription.subscription.organizationId,
        connectionId: subscription.subscription.connectionId,
        entryId: parsedEvent.entryId,
        publishedVersion: parsedEvent.publishedVersion,
      }))
    ) {
      logger.info(
        {
          subscriptionId: subscription.subscription.id,
          organizationId: subscription.subscription.organizationId,
          eventType: parsedEvent.eventType,
          hasContentTypeId: Boolean(parsedEvent.contentTypeId),
          publishedVersion: parsedEvent.publishedVersion,
        },
        "contentful webhook ignored recent hyperlocalise writeback",
      );
      return c.json(
        {
          ok: true,
          ignored: true,
          eventType: parsedEvent.eventType,
          reason: "hyperlocalise_writeback_loop",
        },
        202,
      );
    }

    const record = await recordContentfulWebhookEvent({
      organizationId: subscription.subscription.organizationId,
      connectionId: subscription.subscription.connectionId,
      subscriptionId: subscription.subscription.id,
      event: parsedEvent,
    });

    await db
      .update(schema.contentfulWebhookSubscriptions)
      .set({
        lastDeliveryId: parsedEvent.providerEventId,
        lastDeliveredAt: new Date(),
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.contentfulWebhookSubscriptions.id, subscription.subscription.id));

    if (!record.inserted) {
      logger.info(
        {
          subscriptionId: subscription.subscription.id,
          organizationId: subscription.subscription.organizationId,
          eventId: record.event.id,
          eventType: parsedEvent.eventType,
        },
        "contentful webhook ignored duplicate delivery",
      );
      return c.json({ ok: true, duplicate: true }, 202);
    }

    logger.info(
      {
        subscriptionId: subscription.subscription.id,
        organizationId: subscription.subscription.organizationId,
        eventId: record.event.id,
        eventType: parsedEvent.eventType,
        hasEntryId: Boolean(parsedEvent.entryId),
        hasContentTypeId: Boolean(parsedEvent.contentTypeId),
      },
      "contentful webhook dispatch started",
    );

    const { contentTypeIds } = subscription.connection;
    if (
      parsedEvent.contentTypeId &&
      contentTypeIds.length > 0 &&
      !contentTypeIds.includes(parsedEvent.contentTypeId)
    ) {
      // Reported for a project sync. Automations keep to the content types of the connection.
      return c.json({ ok: true, eventId: record.event.id, dispatched: 0 }, 202);
    }

    const results = await dispatchWorkspaceAutomationsForContentfulWebhook({
      organizationId: subscription.subscription.organizationId,
      connectionId: subscription.subscription.connectionId,
      contentfulWebhookEventId: record.event.id,
      entryId: parsedEvent.entryId,
      contentTypeId: parsedEvent.contentTypeId,
    });
    const enqueued = results.filter((result) => result.outcome === "enqueued").length;
    const skipped = results.filter((result) => result.outcome === "skipped").length;

    logger.info(
      {
        subscriptionId: subscription.subscription.id,
        organizationId: subscription.subscription.organizationId,
        eventId: record.event.id,
        resultCount: results.length,
        enqueued,
        skipped,
      },
      "contentful webhook dispatch completed",
    );

    return c.json(
      {
        ok: true,
        eventId: record.event.id,
        dispatched: enqueued,
      },
      202,
    );
  });
}
