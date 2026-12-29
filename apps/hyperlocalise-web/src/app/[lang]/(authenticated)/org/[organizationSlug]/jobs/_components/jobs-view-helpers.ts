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
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import {
  buildJobContentEditorHref,
  canOpenJobContentEditor,
  type JobContentEditorTarget,
} from "@/lib/projects/job-content-editor-routing";
import { resolveJobProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { compareDueSoonestFirst } from "@/packages/jobs/tracking-jobs/job-order";
import type { JobsView } from "@/packages/jobs/tracking-jobs/job-list-controls";

export type JobsViewMode = JobsView;

export const JOBS_VIEW_MODE_STORAGE_KEY = "project-jobs-view-mode:v1";
/** The workspace's list has no board, so its choice is another one. */
const WORKSPACE_VIEW_MODE_STORAGE_KEY = "workspace-jobs-view-mode:v1";

type DatedJob = { externalDueDate: string | null; dueAt?: string | null };

/** The provider's due date for a job mirrored from a TMS, or a native job's own. */
export function jobDueDate(job: DatedJob): string | null {
  return job.externalDueDate ?? job.dueAt ?? null;
}

type DueJob = DatedJob & { updatedAt: string; completedAt: string | null };

/** Work due first, then the most recent, by `jobDueDate`. */
export function compareJobsDueSoonestFirst(a: DueJob, b: DueJob) {
  return compareDueSoonestFirst({ ...a, dueDate: jobDueDate(a) }, { ...b, dueDate: jobDueDate(b) });
}

export { buildJobContentEditorHref, canOpenJobContentEditor, type JobContentEditorTarget };

export function readJobsViewMode(isProject = true): JobsViewMode {
  if (!isProject) {
    const stored = readBrowserLocalStorageItem(WORKSPACE_VIEW_MODE_STORAGE_KEY);
    return stored === "table" ? stored : "row";
  }
  const stored = readBrowserLocalStorageItem(JOBS_VIEW_MODE_STORAGE_KEY);
  if (stored === "row" || stored === "kanban" || stored === "table") {
    return stored;
  }

  return "kanban";
}

export function writeJobsViewMode(mode: JobsViewMode, isProject = true) {
  writeBrowserLocalStorageItem(
    isProject ? JOBS_VIEW_MODE_STORAGE_KEY : WORKSPACE_VIEW_MODE_STORAGE_KEY,
    mode,
  );
}

export function buildJobDetailHref(
  organizationSlug: string,
  projectId: string | null | undefined,
  jobId: string,
) {
  const resolvedProjectId = resolveJobProjectId(projectId, jobId);
  if (!resolvedProjectId) {
    return null;
  }

  return `/org/${organizationSlug}/projects/${encodeURIComponent(resolvedProjectId)}/jobs/${encodeURIComponent(jobId)}`;
}
