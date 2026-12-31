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
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { GoSvcTaskAfter } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JobComesAfterField } from "@/packages/jobs/editing-jobs/job-comes-after-field";
import { jobComesAfterFieldMessages as messages } from "@/packages/jobs/editing-jobs/job-comes-after-field.messages";

import { buildJobDetailHref } from "../../../../../jobs/_components/jobs-view-helpers";
import { jobDetailTaskLayoutFromRecord } from "./job-detail-layout-helpers";
import type { JobDetailRecord } from "./job-detail-types";

function saveErrorMessage(error: unknown, intl: ReturnType<typeof useIntl>) {
  if (error instanceof GoSvcClientError) {
    switch (error.code) {
      case "after_job_cycle":
        return intl.formatMessage(messages.cycleError);
      case "after_job_not_open":
        return intl.formatMessage(messages.notOpenError);
      case "after_job_unsupported":
        return intl.formatMessage(messages.unsupportedError);
    }
  }
  return intl.formatMessage(messages.saveFailed);
}

/** What a manager needs to change the task a task comes after. */
export type WorkspaceJobComesAfterFieldEditing = {
  /** The task whose earlier task is changed. */
  jobId: string;
  /** The task page's query, updated with the saved status and earlier task. */
  queryKey: readonly unknown[];
  disabled?: boolean;
};

/**
 * `JobComesAfterField` with the earlier task, which is in the same project. With `editing`, it
 * loads the project's other open tasks and saves the one a manager picks.
 */
export function WorkspaceJobComesAfterField({
  organizationSlug,
  projectId,
  afterJobId,
  waiting,
  linkOnlyWhenReadable = false,
  editing,
}: {
  organizationSlug: string;
  projectId: string;
  afterJobId: string | null;
  waiting: boolean;
  /**
   * For someone here only through a task they own: the earlier task is linked only when they
   * can open it too, which is when it loads.
   */
  linkOnlyWhenReadable?: boolean;
  editing?: WorkspaceJobComesAfterFieldEditing;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const earlierJob = useQuery({
    queryKey: ["job", organizationSlug, projectId, afterJobId] as const,
    queryFn: async () =>
      (await goSvcClient.job.get<JobDetailRecord>(organizationSlug, afterJobId!)).job,
    enabled: Boolean(afterJobId),
    retry: false,
  });
  const title = earlierJob.data
    ? jobDetailTaskLayoutFromRecord(earlierJob.data, intl).title
    : intl.formatMessage(messages.earlierTask);
  const href =
    !afterJobId || (linkOnlyWhenReadable && !earlierJob.data)
      ? null
      : buildJobDetailHref(organizationSlug, projectId, afterJobId);

  const { jobId, queryKey } = editing ?? {};
  const candidates = useQuery({
    queryKey: ["job-after-candidates", organizationSlug, jobId] as const,
    queryFn: async () => (await goSvcClient.job.afterCandidates(organizationSlug, jobId!)).jobs,
    enabled: pickerOpen && Boolean(jobId),
  });

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextAfterJobId: string | null) =>
      (await goSvcClient.job.setAfter(organizationSlug, jobId!, { afterJobId: nextAfterJobId }))
        .job,
    onSuccess: async (job: GoSvcTaskAfter) => {
      queryClient.setQueryData(queryKey!, (current: unknown) =>
        current && typeof current === "object" && !Array.isArray(current)
          ? { ...current, afterJobId: job.afterJobId, status: job.status }
          : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["job-after-candidates", organizationSlug, jobId],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.saveFailed), saveErrorMessage(error, intl));
    },
  });

  return (
    <JobComesAfterField
      earlierTask={afterJobId ? { id: afterJobId, title } : null}
      waiting={waiting}
      renderLink={href ? (props) => <OrgNavLink href={href} {...props} /> : undefined}
      picker={
        editing
          ? {
              options: candidates.data ?? [],
              isLoading: candidates.isLoading,
              disabled: editing.disabled || save.isPending,
              onOpenChange: setPickerOpen,
              onChange: (nextAfterJobId) => save.mutate(nextAfterJobId),
            }
          : undefined
      }
      done={done.markAt()}
      notice={failure.notice}
    />
  );
}
