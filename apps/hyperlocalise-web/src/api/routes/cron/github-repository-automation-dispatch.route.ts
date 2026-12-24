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

import { verifyCronRequest } from "@/api/routes/cron/cron-auth";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";
import { runGithubRepositoryAutomationScheduler } from "@/lib/agents/github/github-repository-automation-scheduler";
import { runGithubRepositoryAutomationWorker } from "@/lib/agents/github/github-repository-automation-worker";
import { runWorkspaceAutomationScheduler } from "@/lib/agents/workspace-automation-scheduler";
import { runVisualWorkflowScheduler } from "@/lib/visual-workflows/visual-workflow-scheduler";
import { pauseArchivedWorkspaces } from "@/lib/workspace/pause-archived-workspaces";

const logger = createLogger("cron-github-repository-automation-dispatch");

export function createGithubRepositoryAutomationDispatchRoutes() {
  return new Hono().get("/", async (c) => {
    logger.info("cron tick received");

    const auth = verifyCronRequest(c.req.raw);
    if (!auth.ok) {
      if (auth.reason === "misconfigured") {
        logger.warn({ reason: "misconfigured" }, "cron tick rejected; CRON_SECRET is not set");
        return c.json({ error: "github_repository_automation_dispatch_misconfigured" }, 503);
      }

      logger.warn(
        {
          reason: "unauthorized",
          hasAuthorizationHeader: auth.hasAuthorizationHeader,
          hasCronSecretHeader: auth.hasCronSecretHeader,
        },
        "cron tick rejected; missing or invalid cron secret",
      );
      return c.json({ error: "unauthorized" }, 401);
    }

    // First, so that nothing below starts a run for a workspace that nobody can open.
    const pausedInArchivedWorkspaces = await pauseArchivedWorkspaces();
    const schedulerResults = await runGithubRepositoryAutomationScheduler({
      limit: env.GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK,
    });
    const workspaceAutomationSchedulerResults = await runWorkspaceAutomationScheduler({
      limit: env.GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK,
    });
    const visualWorkflowSchedulerResults = await runVisualWorkflowScheduler({
      limit: env.GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK,
    });

    const workerResults = await runGithubRepositoryAutomationWorker({
      limit: env.GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK,
    });

    logger.info(
      {
        pausedInArchivedWorkspaces,
        scheduler: {
          processed: schedulerResults.processed,
          enqueued: schedulerResults.enqueued,
          skipped: schedulerResults.skipped,
        },
        workspaceAutomationScheduler: {
          processed: workspaceAutomationSchedulerResults.processed,
          enqueued: workspaceAutomationSchedulerResults.enqueued,
          skipped: workspaceAutomationSchedulerResults.skipped,
        },
        visualWorkflowScheduler: {
          processed: visualWorkflowSchedulerResults.processed,
          enqueued: visualWorkflowSchedulerResults.enqueued,
          skipped: visualWorkflowSchedulerResults.skipped,
        },
        worker: {
          processed: workerResults.processed,
          started: workerResults.started,
          skipped: workerResults.skipped,
        },
      },
      "cron tick completed",
    );

    return c.json(
      {
        results: {
          scheduler: schedulerResults,
          workspaceAutomationScheduler: workspaceAutomationSchedulerResults,
          visualWorkflowScheduler: visualWorkflowSchedulerResults,
          worker: workerResults,
        },
      },
      200,
    );
  });
}
