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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { apiClient } from "@/lib/api-client-instance";

import type { JobDetailRecord } from "./job-detail-types";
import { JobDueDateInput } from "@/packages/jobs/editing-jobs/job-due-date-input";
import { jobDueDateInputMessages as messages } from "@/packages/jobs/editing-jobs/job-due-date-input.messages";

export function NativeJobDueDateField({
  organizationSlug,
  jobId,
  dueAt,
  closed,
  queryKey,
  disabled,
}: {
  organizationSlug: string;
  jobId: string;
  dueAt: string | null | undefined;
  closed?: boolean;
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();

  const saveDueAt = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextDueAt: string | null) => {
      const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$patch({
        param: { organizationSlug, jobId },
        json: { dueAt: nextDueAt },
      });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.saveFailed));
      }
      const body = (await response.json()) as { job: JobDetailRecord };
      return body.job;
    },
    onSuccess: async (job) => {
      queryClient.setQueryData(queryKey, (current: unknown) =>
        current && typeof current === "object" ? { ...current, dueAt: job.dueAt ?? null } : job,
      );
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <JobDueDateInput
        appearance="pill"
        dueAt={dueAt}
        closed={closed}
        disabled={disabled || saveDueAt.isPending}
        onSave={(nextDueAt) => saveDueAt.mutate(nextDueAt)}
        onClear={() => saveDueAt.mutate(null)}
      />
    </WithFailureNotice>
  );
}
