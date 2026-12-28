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

import type { ContentSyncConfig } from "@/lib/agents/content-sync/content-sync-types";
import { loadGitLabConnectionCredentials } from "@/lib/gitlab/connections";
import {
  deleteGitLabWebhook,
  gitlabWebhookSecret,
  gitlabWebhookUrl,
  registerGitLabPushWebhook,
} from "@/lib/gitlab/webhooks";
import { createLogger } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

const logger = createLogger("gitlab-push-webhook");

export type GitLabPushWebhookError = {
  code: "content_sync_gitlab_webhook_refused" | "content_sync_gitlab_webhook_failed";
  message: string;
};

const WEBHOOK_REFUSED: GitLabPushWebhookError = {
  code: "content_sync_gitlab_webhook_refused",
  message:
    "GitLab didn't let Hyperlocalise add a push webhook: the connection's token needs the api scope and at least the Maintainer role in this repository. Turn off Sync on push, or use a token with that access.",
};

const WEBHOOK_FAILED: GitLabPushWebhookError = {
  code: "content_sync_gitlab_webhook_failed",
  message: "GitLab couldn't add the push webhook just now. Try again, or turn off Sync on push.",
};

/**
 * Keeps a GitLab sync's push webhook in step with its settings: adds one when Sync on push is
 * turned on or the repository changes, removes the old one when it no longer applies, and answers
 * the settings to save. A webhook GitLab refuses to add fails the save; one that can't be removed
 * is logged and left, since its deliveries are ignored anyway.
 */
export async function reconcileGitLabPushWebhook(input: {
  organizationId: string;
  projectId: string;
  /** The saved settings, or null for a new sync. */
  previous: ContentSyncConfig | null;
  /** The settings being saved, or null when the sync is removed. */
  next: ContentSyncConfig | null;
  /** The app's public origin, which GitLab delivers to. */
  origin: string;
}): Promise<Result<ContentSyncConfig | null, GitLabPushWebhookError>> {
  const { organizationId, projectId } = input;
  const previous = input.previous?.provider === "gitlab" ? input.previous : null;
  const oldHook = previous?.gitlabWebhook;
  // The client never chooses the webhook: only what this function decides is saved.
  const next = input.next ? { ...input.next, gitlabWebhook: undefined } : null;
  let saved: ContentSyncConfig | null = next;

  if (next?.provider === "gitlab" && next.syncOnPush) {
    const access = await loadGitLabConnectionCredentials({
      organizationId,
      connectionId: next.gitlabConnectionId,
    });
    if (isErr(access) || !access.value) {
      return err(WEBHOOK_FAILED);
    }
    // A repository's id means something else on another server.
    if (
      oldHook &&
      previous.connectionId === next.connectionId &&
      oldHook.serverUrl === access.value.baseUrl
    ) {
      return ok({ ...next, gitlabWebhook: oldHook });
    }
    const address = { projectId, key: randomUUID() };
    const registered = await registerGitLabPushWebhook({
      accessToken: access.value.accessToken,
      baseUrl: access.value.baseUrl,
      repositoryId: next.connectionId,
      url: gitlabWebhookUrl(input.origin, address),
      secret: gitlabWebhookSecret(address),
    });
    if (isErr(registered)) {
      logger.warn({ projectId, code: registered.error.code }, "gitlab refused the push webhook");
      return err(
        registered.error.code === "gitlab_unauthorized" ||
          registered.error.code === "gitlab_not_found"
          ? WEBHOOK_REFUSED
          : WEBHOOK_FAILED,
      );
    }
    saved = {
      ...next,
      gitlabWebhook: {
        id: registered.value,
        key: address.key,
        serverUrl: access.value.baseUrl,
      },
    };
  }

  if (previous && oldHook) {
    const access = await loadGitLabConnectionCredentials({
      organizationId,
      connectionId: previous.gitlabConnectionId,
    });
    // The connection may be gone, or point at another server by now.
    const credentials = !isErr(access) && access.value;
    const removed =
      credentials && credentials.baseUrl === oldHook.serverUrl
        ? await deleteGitLabWebhook({
            accessToken: credentials.accessToken,
            baseUrl: credentials.baseUrl,
            repositoryId: previous.connectionId,
            webhookId: oldHook.id,
          })
        : null;
    if (!removed || isErr(removed)) {
      logger.warn(
        { projectId, code: removed ? removed.error.code : "gitlab_connection_changed" },
        "gitlab push webhook could not be removed",
      );
    }
  }
  return ok(saved);
}
