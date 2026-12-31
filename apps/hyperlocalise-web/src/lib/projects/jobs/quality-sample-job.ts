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
import { resolveJobProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

/**
 * The job whose strings a quality check samples, or null when the job is no such check. go-svc
 * stores a check as a `review` job (`project-quality-sample.go`).
 */
export function readSampledJobId(job: { kind: string; reviewConfig?: unknown }): string | null {
  const { kind, reviewConfig } = job;
  if (kind !== "review" || !reviewConfig || typeof reviewConfig !== "object") return null;
  const id = (reviewConfig as Record<string, unknown>).sampleOfJobId;
  return typeof id === "string" && id ? id : null;
}

/** Where a reviewer checks a sample, and everyone reads its result. `jobId` is the check's job. */
export function qualityCheckHref(
  organizationSlug: string,
  projectId: string | null | undefined,
  jobId: string,
) {
  const project = resolveJobProjectId(projectId, jobId);
  return project
    ? `/org/${organizationSlug}/projects/${encodeURIComponent(project)}/jobs/${encodeURIComponent(jobId)}/quality-check`
    : null;
}
