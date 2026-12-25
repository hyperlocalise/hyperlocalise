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
import { and, eq, inArray } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { createTranslationJobEventQueue } from "@/lib/workflow/queues";

const logger = createLogger("marketing-email-translation-job");

const COVERED_JOB_STATUSES = ["queued", "running", "waiting_for_review", "succeeded"] as const;

const jobQueue = createTranslationJobEventQueue();

/** The languages, in lower case, that a job of the project already covers for this version of a file. */
async function loadCoveredLocales(input: {
  organizationId: string;
  projectId: string;
  sourceFileId: string;
}): Promise<Set<string>> {
  const { jobs } = schema;
  const rows = await db
    .select({ payload: jobs.inputPayload })
    .from(jobs)
    .where(
      and(
        eq(jobs.organizationId, input.organizationId),
        eq(jobs.projectId, input.projectId),
        eq(jobs.kind, "translation"),
        inArray(jobs.status, [...COVERED_JOB_STATUSES]),
      ),
    );
  return new Set(
    rows.flatMap(({ payload }) => {
      const { sourceFileId, targetLocales } = (payload ?? {}) as Record<string, unknown>;
      return sourceFileId === input.sourceFileId && Array.isArray(targetLocales)
        ? targetLocales.map((locale) => String(locale).toLowerCase())
        : [];
    }),
  );
}

/**
 * Opens a translation job for an imported file when the automation asks for one, and has the agent
 * translate it when it asks for that too. Languages that a job already covers are left out.
 */
export async function openTranslationJobForImport(input: {
  automation: WorkspaceAutomationRecord;
  organizationId: string;
  projectId: string;
  sourceFileId: string;
  sourceLocale: string;
  /** The languages that the file still needs. */
  targetLocales: readonly string[];
}): Promise<{ jobId?: string; warning?: string }> {
  const { createNativeTmsJob: jobConfig, assignTranslateWithAgent } = input.automation.toolConfig;
  if (!jobConfig?.enabled) {
    return {};
  }
  const chosen =
    jobConfig.useProjectTargetLocales === false && jobConfig.targetLocales.length > 0
      ? new Set(jobConfig.targetLocales.map((locale) => locale.toLowerCase()))
      : null;
  const wanted = input.targetLocales.filter(
    (locale) => !chosen || chosen.has(locale.toLowerCase()),
  );
  if (wanted.length === 0) {
    return {};
  }
  const covered = await loadCoveredLocales(input);
  const targetLocales = wanted.filter((locale) => !covered.has(locale.toLowerCase()));
  if (targetLocales.length === 0) {
    return {};
  }

  const job = await createFileTranslationJob({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceFileId: input.sourceFileId,
    sourceLocale: input.sourceLocale,
    targetLocales,
  });
  if (!job.ok) {
    logger.warn({ code: job.code, message: job.message }, "translation job not created");
    return { warning: `Could not create a translation job: ${job.message}` };
  }
  if (assignTranslateWithAgent?.enabled) {
    const started = await enqueueExistingFileTranslationJob({
      organizationId: input.organizationId,
      jobId: job.jobId,
      jobQueue,
    });
    // The job stays open for a person to start.
    if (!started.ok) {
      logger.warn({ jobId: job.jobId, code: started.code }, "translation job not started");
      return { jobId: job.jobId, warning: "A translation job was created, but could not start." };
    }
  }
  return { jobId: job.jobId };
}
