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
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import type { GoSvcQualitySample } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { qualityCheckHref } from "@/lib/projects/jobs/quality-sample-job";
import { SampleCard } from "@/packages/qa/checking-samples/sample-card";

import { workspaceJobQualityCheckMessages as messages } from "./workspace-job-quality-check.messages";

export const qualitySamplesQueryKey = (organizationSlug: string) =>
  ["quality-samples", organizationSlug] as const;

/** `SampleCard` for a job, which loads and saves it: a finished job, or the check's own job. */
export function WorkspaceJobQualityCheck({
  organizationSlug,
  projectId,
  jobId,
  jobName,
  isOwnPage,
  jobQueryKey,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  jobName: string;
  /** The job is the check itself. */
  isOwnPage: boolean;
  jobQueryKey: QueryKey;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const samplesQuery = useQuery({
    queryKey: [...qualitySamplesQueryKey(organizationSlug), jobId],
    queryFn: () => goSvcClient.job.qualitySamples(organizationSlug, jobId),
  });

  // Each change makes or opens a job, so the lists change with it.
  const refresh = () =>
    Promise.all(
      [qualitySamplesQueryKey(organizationSlug), jobQueryKey, ["jobs", organizationSlug]].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );

  if (samplesQuery.isPending) return null;
  if (!samplesQuery.data) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        retrying={samplesQuery.isFetching}
        onRetry={() => void samplesQuery.refetch()}
      />
    );
  }

  const { samples, choices, reviewers, translator, canManage } = samplesQuery.data;
  if (samples.length === 0 && !(canManage && choices.length > 0)) return null;
  return (
    // It comes a moment after the rest of the page.
    <Box entrance="fade">
      <SampleCard<GoSvcQualitySample>
        samples={samples}
        canManage={canManage}
        choices={choices}
        reviewers={reviewers}
        translator={translator}
        isOwnPage={isOwnPage}
        renderLink={(sample) => {
          // Whoever isn't checking reads the strings once there is a result.
          const href =
            sample.canCheck || sample.status === "done"
              ? qualityCheckHref(organizationSlug, projectId, sample.id)
              : null;
          return href ? <OrgNavLink href={href} /> : null;
        }}
        onStart={async (values) => {
          await withGoSvcErrorReason(
            goSvcClient.job.startQualitySample(organizationSlug, jobId, {
              ...values,
              title: intl.formatMessage(messages.checkTitle, { job: jobName }),
              jobTitle: jobName,
            }),
          );
          await refresh();
        }}
        onAct={async (sample, action) => {
          await withGoSvcErrorReason(
            goSvcClient.job.actOnQualitySample(organizationSlug, sample.id, {
              action,
              ...(action === "rest"
                ? { title: intl.formatMessage(messages.restTitle, { job: sample.checkedJobTitle }) }
                : {}),
            }),
          );
          await refresh();
        }}
      />
    </Box>
  );
}
