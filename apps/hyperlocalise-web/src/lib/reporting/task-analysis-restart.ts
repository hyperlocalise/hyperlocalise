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
import { and, eq, sql, type SQL } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import type { ReportStep } from "./report-units";
import { startTaskAnalysis } from "./task-analysis-start";

/** A pending analysis that has not moved for this long has stopped, as the Report tab reads it. */
export const TASK_ANALYSIS_STALE_MS = 60 * 60 * 1000;

export type RestartTaskAnalysisError =
  | { code: "job_not_found" }
  | { code: "not_a_task" }
  | { code: "analysis_in_progress" };

export type RestartedTaskAnalysis = { jobId: string; step: ReportStep; status: "pending" };

type TaskInput = { sourceLocale: string; targetLocales: string[]; workflowTaskStep: unknown };

function readTaskInput(inputPayload: unknown): TaskInput | null {
  if (!inputPayload || typeof inputPayload !== "object" || Array.isArray(inputPayload)) return null;
  const payload = inputPayload as Record<string, unknown>;
  const targetLocales = Array.isArray(payload.targetLocales)
    ? payload.targetLocales.filter((locale): locale is string => typeof locale === "string")
    : [];
  if (typeof payload.sourceLocale !== "string" || targetLocales.length === 0) return null;
  const metadata = payload.metadata;
  const workflowTaskStep =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>).workflowTaskStep
      : undefined;
  return { sourceLocale: payload.sourceLocale, targetLocales, workflowTaskStep };
}

/**
 * The Reports step a task for people is analysed as, or null for a job that is not one: an
 * agent's job records its analysis as it runs, and a provider's job is analysed by the provider.
 * Translate tasks are translation work; post-edit and proofread tasks are review work.
 */
function taskStep(kind: string, workflowTaskStep: unknown): ReportStep | null {
  if (kind === "proofread") return "review";
  if (kind === "translation" && workflowTaskStep === "translate") return "translation";
  return null;
}

/**
 * Analyses a task for people again, on request, as when it was created: its strings in each
 * language are recorded against the project's translation memory for Reports and its match-band
 * analysis. Strings whose source text has not changed since they were recorded keep their band;
 * strings added to the task or whose text changed are recorded anew.
 *
 * Refuses while an earlier analysis of the task is still running.
 */
export async function restartTaskAnalysis(input: {
  organizationId: string;
  jobId: string;
  /** The jobs the caller can reach. */
  accessWhere: SQL;
  now?: Date;
}): Promise<Result<RestartedTaskAnalysis, RestartTaskAnalysisError>> {
  const [job] = await db
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      kind: schema.jobs.kind,
      assigneeType: schema.jobs.assigneeType,
      inputPayload: schema.jobs.inputPayload,
      detailType: schema.translationJobDetails.type,
      repositorySourceFileId: schema.repositorySourceFileVersions.repositorySourceFileId,
      external: sql<boolean>`exists (select 1 from ${schema.externalJobDetails}
        where ${schema.externalJobDetails.jobId} = ${schema.jobs.id})`,
    })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .leftJoin(
      schema.repositorySourceFileVersions,
      eq(schema.repositorySourceFileVersions.id, schema.translationJobDetails.sourceFileVersionId),
    )
    .where(
      and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.organizationId, input.organizationId),
        input.accessWhere,
      ),
    )
    .limit(1);
  if (!job?.projectId) return err({ code: "job_not_found" });

  const task = readTaskInput(job.inputPayload);
  const step = task ? taskStep(job.kind, task.workflowTaskStep) : null;
  // A task is analysed from its file's strings or the strings it was given; anything else has
  // nothing to analyse.
  const hasStrings = job.detailType === "keys" || job.repositorySourceFileId !== null;
  if (!task || !step || job.assigneeType === "agent" || job.external || !hasStrings) {
    return err({ code: "not_a_task" });
  }

  const [current] = await db
    .select({
      status: schema.reportingTaskAnalyses.status,
      updatedAt: schema.reportingTaskAnalyses.updatedAt,
    })
    .from(schema.reportingTaskAnalyses)
    .where(
      and(
        eq(schema.reportingTaskAnalyses.organizationId, input.organizationId),
        eq(schema.reportingTaskAnalyses.jobId, job.id),
        eq(schema.reportingTaskAnalyses.step, step),
      ),
    )
    .limit(1);
  const now = input.now ?? new Date();
  if (
    current?.status === "pending" &&
    now.getTime() - current.updatedAt.getTime() <= TASK_ANALYSIS_STALE_MS
  ) {
    return err({ code: "analysis_in_progress" });
  }

  await startTaskAnalysis({
    organizationId: input.organizationId,
    projectId: job.projectId,
    jobId: job.id,
    step,
    sourceLocale: task.sourceLocale,
    targetLocales: task.targetLocales,
    repositorySourceFileId: job.detailType === "keys" ? null : job.repositorySourceFileId,
  });
  return ok({ jobId: job.id, step, status: "pending" });
}
