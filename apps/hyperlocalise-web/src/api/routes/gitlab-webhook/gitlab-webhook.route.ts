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
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { normalizeContentSyncConfig } from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import {
  GITLAB_PUSH_EVENT,
  gitlabWebhookSecret,
  parseGitLabPush,
  verifyGitLabWebhookToken,
} from "@/lib/gitlab/webhooks";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";
import {
  contentSyncRunsOnPush,
  startProjectContentSyncRun,
} from "@/lib/projects/content-sync/project-content-sync";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";
import { createProjectContentSyncQueue } from "@/workflows/adapters";

const logger = createLogger("gitlab-webhook");

/** A push lists the files of its newest 20 commits, so a large one runs to megabytes. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

/**
 * Push events from the webhook a GitLab project sync adds to its repository. A push to the branch
 * the sync reads starts a run. A delivery that isn't for a run is acknowledged all the same,
 * because GitLab turns off a webhook whose deliveries keep failing.
 */
export function createGitLabWebhookRoutes(
  options: { projectContentSyncQueue?: ProjectContentSyncQueue } = {},
) {
  return new Hono().post(
    "/content-sync/:projectId/:key",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: "payload_too_large" }, 413),
    }),
    async (c) => {
      const projectId = c.req.param("projectId");
      const key = c.req.param("key");
      const event = c.req.header("x-gitlab-event");
      const log = logger.child({
        delivery: c.req.header("x-gitlab-event-uuid"),
        event,
        projectId,
      });

      if (
        !verifyGitLabWebhookToken(
          c.req.header("x-gitlab-token"),
          gitlabWebhookSecret({ projectId, key }),
        )
      ) {
        log.warn("gitlab webhook token did not verify");
        return c.json({ error: "invalid_token" }, 401);
      }
      if (event !== GITLAB_PUSH_EVENT) {
        return c.body(null, 204);
      }
      const payload = safeJsonParse(await c.req.text());
      if (isErr(payload)) {
        return c.json({ error: "invalid_payload" }, 400);
      }
      const push = parseGitLabPush(payload.value);
      if (!push) {
        return c.body(null, 204);
      }

      const syncs = await db
        .select()
        .from(schema.projectContentSyncs)
        .where(eq(schema.projectContentSyncs.projectId, projectId));
      const sync = syncs.find(({ syncConfig }) => {
        const config = normalizeContentSyncConfig(syncConfig);
        return (
          config?.provider === "gitlab" &&
          contentSyncRunsOnPush(config) &&
          config.gitlabWebhook?.key === key &&
          config.connectionId === push.repositoryId &&
          (config.branch || push.defaultBranch) === push.branch
        );
      });
      if (!sync) {
        log.info("gitlab push ignored: no sync on push reads this branch");
        return c.body(null, 204);
      }

      const started = await startProjectContentSyncRun({
        sync,
        trigger: "push",
        userId: null,
        queue: options.projectContentSyncQueue ?? createProjectContentSyncQueue(),
      });
      if (isErr(started)) {
        // A push during a run starts another when that one ends; an archived project takes no files.
        log.info({ reason: started.error.code }, "gitlab push did not start a content sync run");
      } else {
        log.info({ runId: started.value.id }, "gitlab push started a content sync run");
      }
      return c.body(null, 202);
    },
  );
}
