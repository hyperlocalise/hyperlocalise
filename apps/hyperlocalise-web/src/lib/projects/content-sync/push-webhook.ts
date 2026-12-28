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
import { isErr, type Result } from "@/lib/primitives/result/results";

import {
  type BitbucketPushWebhookError,
  reconcileBitbucketPushWebhook,
} from "./bitbucket-push-webhook";
import {
  type ContentfulPublishWebhookError,
  ensureContentfulPublishWebhook,
} from "./contentful-publish-webhook";
import { type GitLabPushWebhookError, reconcileGitLabPushWebhook } from "./gitlab-push-webhook";

export type PushWebhookError =
  | BitbucketPushWebhookError
  | ContentfulPublishWebhookError
  | GitLabPushWebhookError;

/**
 * Adds, keeps or removes the webhook a sync needs to run on push, and answers the settings to
 * save. GitHub needs none: its app already reports pushes. Contentful shares the webhook of its
 * connection, which stays when the sync goes. The service being saved goes first, so
 * a refused webhook leaves the one of the service the sync moves away from.
 */
export async function reconcilePushWebhook(
  input: Parameters<typeof reconcileBitbucketPushWebhook>[0],
): Promise<Result<ContentSyncConfig | null, PushWebhookError>> {
  if (input.next?.provider === "gitlab") {
    const added = await reconcileGitLabPushWebhook(input);
    return isErr(added) ? added : reconcileBitbucketPushWebhook({ ...input, next: added.value });
  }
  if (input.next?.provider === "contentful" && input.next.syncOnPush) {
    const ensured = await ensureContentfulPublishWebhook({
      organizationId: input.organizationId,
      config: input.next,
    });
    if (isErr(ensured)) {
      return ensured;
    }
  }
  const added = await reconcileBitbucketPushWebhook(input);
  // Nothing is added for GitLab here, so this only removes.
  return isErr(added) ? added : reconcileGitLabPushWebhook({ ...input, next: added.value });
}
