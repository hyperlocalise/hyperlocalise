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
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TmsProviderLiveFile } from "@/lib/providers/jobs/tms-provider-live";

import { tmsLiveFileToProjectFileRecord } from "./job-source-file-mappers";
import { WorkspaceJobSourceFiles } from "./workspace-job-source-files";
import type { ContentEditorQueueFilter } from "@/components/content-editor/queue/content-editor-queue-filter";
import { tmsLiveJobFilesSectionMessages as messages } from "./tms-live-job-files-section.messages";

function tmsLiveJobFilesQueryKey(organizationSlug: string, encodedJobId: string) {
  return ["tms-provider-job-files", organizationSlug, encodedJobId] as const;
}

export function TmsLiveJobFilesSection({
  organizationSlug,
  projectId,
  encodedJobId,
  highlightLocale,
  queueFilter,
}: {
  organizationSlug: string;
  projectId: string;
  encodedJobId: string;
  highlightLocale?: string | null;
  queueFilter?: ContentEditorQueueFilter;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const filesQuery = useQuery({
    queryKey: tmsLiveJobFilesQueryKey(organizationSlug, encodedJobId),
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.listJobFiles<TmsProviderLiveFile>(
          organizationSlug,
          encodedJobId,
        );
        return body.files;
      } catch (error) {
        const status = error instanceof GoSvcClientError ? (error.status ?? 0) : 0;
        throw new Error(intl.formatMessage(messages.failedToLoadTaskFiles, { status }), {
          cause: error,
        });
      }
    },
  });

  const files = (filesQuery.data ?? []).map(tmsLiveFileToProjectFileRecord);

  return (
    <WorkspaceJobSourceFiles
      organizationSlug={organizationSlug}
      projectId={projectId}
      encodedJobId={encodedJobId}
      files={files}
      isLoading={filesQuery.isLoading}
      isError={filesQuery.isError}
      errorMessage={
        filesQuery.error instanceof Error
          ? filesQuery.error.message
          : intl.formatMessage(messages.unableToLoadTaskFiles)
      }
      emptyMessage={intl.formatMessage(messages.noFilesLinked)}
      highlightLocale={highlightLocale ?? null}
      queueFilter={queueFilter}
    />
  );
}
