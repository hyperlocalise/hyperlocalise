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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { JobProviderActionId } from "@/lib/providers/jobs/job-provider-actions";
import {
  resolveDefaultJobContentEditorQueueFilter,
  type JobContentEditorQueueFilterContext,
} from "@/lib/projects/job-content-editor-routing";
import { resolveEncodedProviderJobId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { JobAgentRunDiffReviewSection } from "./job-agent-run-diff-review-section";
import { jobProviderDetailSectionMessages as messages } from "./job-provider-detail-section.messages";
import { JobProviderDetailSectionView } from "./job-provider-detail-section-view";
import type { AgentRunRecord, ProviderBackedJobFields } from "./job-detail-types";
import { SyncedJobSourceFilesSection } from "./tms/synced-job-source-files-section";
import { TmsLiveJobFilesSection } from "./tms/tms-live-job-files-section";

export type {
  AgentRunRecord,
  ProviderActionAvailability,
  ProviderBackedJobFields,
  ProviderSourceFile,
} from "./job-detail-types";

function actionErrorMessage(error: unknown, fallback: string) {
  if (error instanceof GoSvcClientError && error.status !== null) {
    const detail = error.message || error.code;
    return detail ? `${fallback}: ${detail}` : `${fallback} (${error.status})`;
  }
  return fallback;
}

export function JobProviderDetailSection({
  job,
  jobId,
  organizationSlug,
  projectId,
  showAgentActions = true,
  showProviderMetadata = true,
}: {
  job: ProviderBackedJobFields & JobContentEditorQueueFilterContext;
  jobId: string;
  organizationSlug: string;
  projectId: string | null;
  showAgentActions?: boolean;
  showProviderMetadata?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const jobQueryKey = ["job", organizationSlug, projectId ?? "workspace", jobId] as const;
  const agentRunsQueryKey = ["job-agent-runs", organizationSlug, jobId] as const;

  const agentRunsQuery = useQuery({
    queryKey: agentRunsQueryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.job.listAgentRuns<AgentRunRecord>(organizationSlug, jobId);
        return body.agentRuns;
      } catch (error) {
        throw new Error(
          intl.formatMessage(messages.failedToLoadAgentRuns, {
            status: error instanceof GoSvcClientError ? (error.status ?? 0) : 0,
          }),
          { cause: error },
        );
      }
    },
    refetchInterval: (query) => {
      const runs = query.state.data;
      if (!runs) {
        return false;
      }

      const hasActiveRun = runs.some((run) => run.status === "queued" || run.status === "running");
      return hasActiveRun ? 3000 : false;
    },
  });

  const startAgentRun = useMutation({
    mutationFn: async (action: JobProviderActionId) => {
      try {
        const body = await goSvcClient.job.createAgentRun<AgentRunRecord>(organizationSlug, jobId, {
          action,
        });
        return body.agentRun;
      } catch (error) {
        throw new Error(
          actionErrorMessage(error, intl.formatMessage(messages.failedToStartAgentRun)),
          { cause: error },
        );
      }
    },
    onSuccess: async (_data, action) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: agentRunsQueryKey }),
        queryClient.invalidateQueries({ queryKey: jobQueryKey }),
      ]);
      toast.success(
        intl.formatMessage(
          action === "translate_with_agent"
            ? messages.translationAgentRunning
            : messages.agentRunQueued,
        ),
      );
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.failedToStartAgentRun),
      );
    },
  });

  return (
    <JobProviderDetailSectionView
      job={job}
      jobId={jobId}
      organizationSlug={organizationSlug}
      projectId={projectId}
      showProviderMetadata={showProviderMetadata}
      showAgentActions={showAgentActions}
      agentRuns={agentRunsQuery.data}
      agentRunsLoading={agentRunsQuery.isLoading}
      agentRunsError={agentRunsQuery.isError ? agentRunsQuery.error : undefined}
      pendingActionId={startAgentRun.isPending ? startAgentRun.variables : null}
      onStartAgentRun={(actionId) => startAgentRun.mutate(actionId)}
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
      renderDiffReview={(props) => (
        <JobAgentRunDiffReviewSection
          jobId={props.jobId}
          organizationSlug={props.organizationSlug}
          agentRuns={props.agentRuns}
          agentRunsLoading={props.agentRunsLoading}
        />
      )}
    />
  );
}
