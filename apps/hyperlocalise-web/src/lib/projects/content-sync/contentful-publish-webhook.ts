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
import type { ContentSyncConfig } from "@/lib/agents/content-sync/content-sync-types";
import { loadContentfulConnectionWithToken } from "@/lib/contentful/contentful-connection-access";
import { syncContentfulProviderWebhookForConnection } from "@/lib/contentful/webhook-provider";
import { createLogger } from "@/lib/log";
import { err, ok, type Result } from "@/lib/primitives/result/results";

const logger = createLogger("contentful-publish-webhook");

export type ContentfulPublishWebhookError = {
  code: "content_sync_contentful_webhook_failed";
  message: string;
};

/**
 * Makes sure the connection's webhook reports publishes of the sync's content types. A connection
 * has one webhook, shared by its automations and syncs, so nothing is removed with a sync.
 */
export async function ensureContentfulPublishWebhook(input: {
  organizationId: string;
  config: ContentSyncConfig;
}): Promise<Result<void, ContentfulPublishWebhookError>> {
  const { connectionId, contentTypeIds } = input.config;
  const loaded = await loadContentfulConnectionWithToken({
    organizationId: input.organizationId,
    connectionId,
  });
  const synced = loaded
    ? await syncContentfulProviderWebhookForConnection({
        organizationId: input.organizationId,
        connectionId,
        accessToken: loaded.token,
        alsoContentTypeIds: contentTypeIds,
      })
    : null;
  if (synced && !synced.subscription.lastError) {
    return ok(undefined);
  }
  logger.warn({ connectionId }, "contentful publish webhook could not be set up");
  return err({
    code: "content_sync_contentful_webhook_failed",
    message:
      "Contentful didn't let Hyperlocalise add a webhook. The connection's token needs permission to manage webhooks in the space. Turn off Sync on publish to save without it.",
  });
}
