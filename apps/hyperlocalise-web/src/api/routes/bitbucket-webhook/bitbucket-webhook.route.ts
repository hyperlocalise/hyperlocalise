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
import { getBitbucketRepository } from "@/lib/bitbucket/client";
import { loadBitbucketAccess } from "@/lib/bitbucket/pipes";
import {
  BITBUCKET_PUSH_EVENT,
  bitbucketPayloadRepositoryUuid,
  bitbucketPushedBranches,
  bitbucketWebhookSecret,
  verifyBitbucketSignature,
} from "@/lib/bitbucket/webhooks";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";
import {
  contentSyncRunsOnPush,
  startProjectContentSyncRun,
} from "@/lib/projects/content-sync/project-content-sync";
import type { ProjectContentSyncQueue } from "@/lib/workflow/types";
import { createProjectContentSyncQueue } from "@/workflows/adapters";

const logger = createLogger("bitbucket-webhook");

/** A webhook's uuid without the braces that Bitbucket writes only in some places. */
function webhookId(value: string | undefined) {
  return value?.replace(/[{}]/g, "").toLowerCase() || null;
}

/**
 * Push events from the webhook a Bitbucket project sync registers on its repository. A push to
 * the branch the sync reads starts a run. Answers are kept plain so they say nothing to anyone
 * probing the address, and a delivery that isn't for a run is acknowledged so Bitbucket stops
 * retrying it.
 */
export function createBitbucketWebhookRoutes(
  options: { projectContentSyncQueue?: ProjectContentSyncQueue } = {},
) {
  return new Hono().post(
    "/content-sync/:projectId",
    bodyLimit({
      maxSize: 1024 * 1024,
      onError: (c) => c.json({ error: "payload_too_large" }, 413),
    }),
    async (c) => {
      const projectId = c.req.param("projectId");
      const event = c.req.header("x-event-key");
      const delivery = c.req.header("x-request-uuid");
      const log = logger.child({ delivery, event, projectId });
      const body = new TextDecoder().decode(await c.req.raw.arrayBuffer());

      if (
        !verifyBitbucketSignature({
          body,
          signature: c.req.header("x-hub-signature"),
          secret: bitbucketWebhookSecret(projectId),
        })
      ) {
        log.warn("bitbucket webhook signature did not verify");
        return c.json({ error: "invalid_signature" }, 401);
      }
      if (event !== BITBUCKET_PUSH_EVENT) {
        return c.body(null, 204);
      }
      const payload = safeJsonParse(body);
      if (isErr(payload)) {
        return c.json({ error: "invalid_payload" }, 400);
      }

      const syncs = await db
        .select()
        .from(schema.projectContentSyncs)
        .where(eq(schema.projectContentSyncs.projectId, projectId));
      const onPush = syncs.flatMap((sync) => {
        const config = normalizeContentSyncConfig(sync.syncConfig);
        return config?.provider === "bitbucket" &&
          contentSyncRunsOnPush(config) &&
          bitbucketPayloadRepositoryUuid(payload.value) === config.connectionId
          ? [{ sync, config }]
          : [];
      });
      // Each sync has a webhook of its own, so two syncs of one repository get two deliveries.
      const hook = webhookId(c.req.header("x-hook-uuid"));
      const named = onPush.filter(
        ({ config }) => hook && webhookId(config.bitbucketWebhookId) === hook,
      );
      const matching = named.length > 0 ? named : onPush;
      if (matching.length === 0) {
        log.info("bitbucket push ignored: no sync on push for this repository");
        return c.body(null, 204);
      }

      const pushed = bitbucketPushedBranches(payload.value);
      let answered = false;
      for (const { sync, config } of matching) {
        // The sync reads its branch, else the repository's main branch, which a push doesn't name.
        let branch = config.branch?.trim() ?? "";
        if (!branch) {
          const access = await loadBitbucketAccess({ localOrganizationId: sync.organizationId });
          const repository = isErr(access)
            ? access
            : await getBitbucketRepository({ ...access.value, fullName: config.resourceKey });
          if (isErr(repository) || !repository.value.mainBranch) {
            log.warn({ syncId: sync.id }, "bitbucket push ignored: main branch not readable");
            continue;
          }
          branch = repository.value.mainBranch;
        }
        if (!pushed.includes(branch)) {
          continue;
        }

        const started = await startProjectContentSyncRun({
          sync,
          trigger: "push",
          userId: null,
          queue: options.projectContentSyncQueue ?? createProjectContentSyncQueue(),
        });
        answered = true;
        if (isErr(started)) {
          // A push during a run starts another when that one ends; an archived project takes no files.
          log.info(
            { reason: started.error.code },
            "bitbucket push did not start a content sync run",
          );
        } else {
          log.info({ runId: started.value.id }, "bitbucket push started a content sync run");
        }
      }
      return c.body(null, answered ? 202 : 204);
    },
  );
}
