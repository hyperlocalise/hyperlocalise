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
import type { ProjectFileContentEditorQueueFilter } from "@/lib/projects/content-editor/queue-filter-schema";
import { projectFileCatQueueFilterSchema } from "@/lib/projects/content-editor/queue-filter-schema";
import {
  canOpenNativeJobContentEditor,
  canOpenProviderJobContentEditor,
} from "@/lib/projects/workspace-resource-capabilities";
import {
  contentEditorWorkspaceQueueAdvancedParam,
  serializeAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { isWaitingTask, readWorkflowTaskStep } from "@/lib/projects/jobs/person-task";
import { resolveJobProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

export const jobContentEditorQueueFilterParam = "queueFilter";
export const jobCatSearchParam = "search";

export type JobContentEditorTarget = {
  id: string;
  kind: "translation" | "research" | "review" | "proofread" | "sync" | "asset_management";
  type: "string" | "file" | "keys" | null;
  status?: "queued" | "running" | "succeeded" | "failed" | "waiting_for_review" | "cancelled";
  afterJobId?: string | null;
  externalProviderKind: string | null;
  externalTargetLocales: string[] | null;
  reviewTargetLocale: string | null;
  inputPayload: unknown;
};

export type JobContentEditorQueueFilterContext = {
  kind?: JobContentEditorTarget["kind"];
  status?: JobContentEditorTarget["status"];
  /** The job's saved input, to tell a person's translate task from other jobs. */
  inputPayload?: unknown;
};

/**
 * The queue a job's editor opens on. A translate task a person holds waits for review like a
 * post-edit or proofread task, but its strings have no text yet, so it opens on the untranslated
 * strings rather than on those waiting for review.
 */
export function resolveDefaultJobContentEditorQueueFilter(
  job: JobContentEditorQueueFilterContext,
): ProjectFileContentEditorQueueFilter {
  if (job.kind === "translation" && readWorkflowTaskStep(job.inputPayload) === "translate") {
    return "untranslated";
  }

  if (job.kind === "review" || job.kind === "proofread" || job.status === "waiting_for_review") {
    return "needs_review";
  }

  if (job.kind === "translation" || job.kind === undefined) {
    return "untranslated";
  }

  return "all";
}

export function parseJobContentEditorQueueFilterParam(
  value: string | undefined,
): ProjectFileContentEditorQueueFilter | undefined {
  if (!value) {
    return undefined;
  }

  const result = projectFileCatQueueFilterSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

function getInputPayloadString(job: JobContentEditorTarget, key: string) {
  if (typeof job.inputPayload !== "object" || !job.inputPayload || !(key in job.inputPayload)) {
    return null;
  }

  const value = (job.inputPayload as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function getInputPayloadStringArray(job: JobContentEditorTarget, key: string) {
  if (typeof job.inputPayload !== "object" || !job.inputPayload || !(key in job.inputPayload)) {
    return [];
  }

  const value = (job.inputPayload as Record<string, unknown>)[key];
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0);
}

export function canOpenJobContentEditor(job: JobContentEditorTarget) {
  // A waiting task's work has not started: its owner opens the editor once the task opens.
  if (isWaitingTask(job)) {
    return false;
  }
  return canOpenProviderJobContentEditor(job) || canOpenNativeJobContentEditor(job);
}

export function buildJobContentEditorHref(
  organizationSlug: string,
  projectId: string | null | undefined,
  job: JobContentEditorTarget,
) {
  const resolvedProjectId = resolveJobProjectId(projectId, job.id);
  if (!resolvedProjectId || !canOpenJobContentEditor(job)) {
    return null;
  }

  const params = new URLSearchParams();
  const isProviderJob = canOpenProviderJobContentEditor(job);

  if (!isProviderJob && job.type === "keys") {
    const targetLocale = getInputPayloadStringArray(job, "targetLocales")[0];
    if (targetLocale) {
      params.set("locale", targetLocale);
    }
    // The job's strings are on one branch; the editor shows the default branch without this.
    const branch = getInputPayloadString(job, "branch");
    if (branch && branch !== DEFAULT_PROJECT_BRANCH_NAME) {
      params.set("branch", branch);
    }
    // Every string of the job, so people can translate as well as review.
    params.set(
      contentEditorWorkspaceQueueAdvancedParam,
      serializeAdvancedQueueFilter({ jobId: job.id })!,
    );
    return `/org/${organizationSlug}/projects/${encodeURIComponent(resolvedProjectId)}/strings?${params.toString()}`;
  }

  if (isProviderJob) {
    const targetLocale = job.externalTargetLocales?.[0] ?? job.reviewTargetLocale;
    if (targetLocale) {
      params.set("targetLocale", targetLocale);
    }

    const sourcePath = getInputPayloadString(job, "sourceFileId");
    if (sourcePath) {
      params.set("sourcePath", sourcePath);
    }
  } else {
    const storedFileId = getInputPayloadString(job, "sourceFileId");
    if (storedFileId) {
      params.set("storedFileId", storedFileId);
    }

    const targetLocale = getInputPayloadStringArray(job, "targetLocales")[0];
    if (targetLocale) {
      params.set("targetLocale", targetLocale);
    }
  }

  const queueFilter = resolveDefaultJobContentEditorQueueFilter(job);
  if (queueFilter !== "all") {
    params.set(jobContentEditorQueueFilterParam, queueFilter);
  }

  const base = `/org/${organizationSlug}/projects/${encodeURIComponent(resolvedProjectId)}/jobs/${encodeURIComponent(job.id)}/strings`;
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
