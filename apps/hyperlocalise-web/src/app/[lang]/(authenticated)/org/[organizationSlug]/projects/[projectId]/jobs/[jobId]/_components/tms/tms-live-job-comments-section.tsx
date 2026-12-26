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
import type { TmsProviderLiveJobComment } from "@/lib/providers/jobs/tms-provider-live";
import { JobTmsComments } from "@/packages/jobs/viewing-jobs/job-tms-comments";
import { jobTmsCommentsMessages as messages } from "@/packages/jobs/viewing-jobs/job-tms-comments.messages";

function tmsLiveJobCommentsQueryKey(organizationSlug: string, encodedJobId: string) {
  return ["tms-provider-job-comments", organizationSlug, encodedJobId] as const;
}

export function TmsLiveJobCommentsSection({
  organizationSlug,
  encodedJobId,
}: {
  organizationSlug: string;
  encodedJobId: string;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const commentsQuery = useQuery({
    queryKey: tmsLiveJobCommentsQueryKey(organizationSlug, encodedJobId),
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.listJobComments<TmsProviderLiveJobComment>(
          organizationSlug,
          encodedJobId,
        );
        return body.comments;
      } catch (error) {
        const status = error instanceof GoSvcClientError ? (error.status ?? 0) : 0;
        throw new Error(intl.formatMessage(messages.failedToLoadComments, { status }), {
          cause: error,
        });
      }
    },
  });

  return (
    <JobTmsComments
      comments={commentsQuery.data ?? []}
      isLoading={commentsQuery.isLoading}
      loadFailed={commentsQuery.isError}
    />
  );
}
