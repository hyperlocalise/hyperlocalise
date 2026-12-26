"use client";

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
  resolveDefaultJobContentEditorQueueFilter,
  type JobContentEditorQueueFilterContext,
} from "@/lib/projects/job-content-editor-routing";
import { resolveEncodedProviderJobId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { JobFoldedFiles } from "@/packages/jobs/viewing-jobs/job-folded-files";
import type { ProviderBackedJobFields } from "./job-detail-types";
import { SyncedJobSourceFilesSection } from "./tms/synced-job-source-files-section";
import { TmsLiveJobFilesSection } from "./tms/tms-live-job-files-section";

export type { ProviderBackedJobFields, ProviderSourceFile } from "./job-detail-types";

/** The files of a job from a TMS, folded until someone asks for them. */
export function JobProviderDetailSection({
  job,
  jobId,
  organizationSlug,
  projectId,
}: {
  job: ProviderBackedJobFields & JobContentEditorQueueFilterContext;
  jobId: string;
  organizationSlug: string;
  projectId: string | null;
}) {
  if (!projectId) {
    return null;
  }

  const encodedJobId = resolveEncodedProviderJobId({
    jobId,
    projectId,
    externalProviderKind: job.externalProviderKind,
    externalJobId: job.externalJobId,
    externalTaskId: job.externalTaskId,
  });
  const highlightLocale = job.externalTargetLocales?.[0] ?? null;
  const queueFilter = resolveDefaultJobContentEditorQueueFilter(job);

  return (
    <JobFoldedFiles
      renderFiles={() =>
        encodedJobId ? (
          <TmsLiveJobFilesSection
            organizationSlug={organizationSlug}
            projectId={projectId}
            encodedJobId={encodedJobId}
            highlightLocale={highlightLocale}
            queueFilter={queueFilter}
          />
        ) : (
          <SyncedJobSourceFilesSection
            organizationSlug={organizationSlug}
            projectId={projectId}
            encodedJobId={jobId}
            providerKind={job.externalProviderKind}
            sourceFiles={job.providerSourceFiles ?? []}
            highlightLocale={highlightLocale}
            queueFilter={queueFilter}
          />
        )
      }
    />
  );
}
