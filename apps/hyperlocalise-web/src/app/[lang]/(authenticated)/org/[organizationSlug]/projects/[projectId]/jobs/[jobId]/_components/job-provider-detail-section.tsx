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

import { JobProviderDetailSectionView } from "./job-provider-detail-section-view";
import type { ProviderBackedJobFields } from "./job-detail-types";
import { SyncedJobSourceFilesSection } from "./tms/synced-job-source-files-section";
import { TmsLiveJobFilesSection } from "./tms/tms-live-job-files-section";

export type { ProviderBackedJobFields, ProviderSourceFile } from "./job-detail-types";

export function JobProviderDetailSection({
  job,
  jobId,
  organizationSlug,
  projectId,
  showProviderMetadata = true,
}: {
  job: ProviderBackedJobFields & JobContentEditorQueueFilterContext;
  jobId: string;
  organizationSlug: string;
  projectId: string | null;
  showProviderMetadata?: boolean;
}) {
  return (
    <JobProviderDetailSectionView
      job={job}
      organizationSlug={organizationSlug}
      projectId={projectId}
      showProviderMetadata={showProviderMetadata}
      renderSourceFiles={({ job: providerJob, organizationSlug: orgSlug, projectId: projId }) => {
        const encodedJobId = resolveEncodedProviderJobId({
          jobId,
          projectId: projId,
          externalProviderKind: providerJob.externalProviderKind,
          externalJobId: providerJob.externalJobId,
          externalTaskId: providerJob.externalTaskId,
        });
        const queueFilter = resolveDefaultJobContentEditorQueueFilter(job);

        if (encodedJobId) {
          return (
            <TmsLiveJobFilesSection
              organizationSlug={orgSlug}
              projectId={projId}
              encodedJobId={encodedJobId}
              highlightLocale={providerJob.externalTargetLocales?.[0] ?? null}
              queueFilter={queueFilter}
            />
          );
        }

        return (
          <SyncedJobSourceFilesSection
            organizationSlug={orgSlug}
            projectId={projId}
            encodedJobId={jobId}
            providerKind={providerJob.externalProviderKind}
            sourceFiles={providerJob.providerSourceFiles ?? []}
            highlightLocale={providerJob.externalTargetLocales?.[0] ?? null}
            queueFilter={queueFilter}
          />
        );
      }}
    />
  );
}
