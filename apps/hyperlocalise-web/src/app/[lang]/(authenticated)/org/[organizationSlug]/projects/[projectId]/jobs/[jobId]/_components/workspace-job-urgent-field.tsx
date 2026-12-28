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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JobUrgentField } from "@/packages/jobs/editing-jobs/job-urgent-field";
import { jobUrgentFieldMessages as messages } from "@/packages/jobs/editing-jobs/job-urgent-field.messages";

import type { JobDetailRecord } from "./job-detail-types";

/** `JobUrgentField` for a job, or with `file` only that file of it, which saves the change. */
export function WorkspaceJobUrgentField({
  organizationSlug,
  jobId,
  urgent,
  file,
  queryKey,
  disabled,
}: {
  organizationSlug: string;
  jobId: string;
  urgent: boolean;
  file?: { id: string; path: string };
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (next: boolean) => {
      const { job } = await client.job.setUrgent<JobDetailRecord>(organizationSlug, jobId, {
        urgent: next,
        ...(file ? { sourceFileId: file.id } : {}),
      });
      return job;
    },
    onSuccess: async (job) => {
      queryClient.setQueryData(queryKey, job);
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: async (error) => {
      const finished = error instanceof GoSvcClientError && error.code === "job_finished";
      failure.show(
        intl.formatMessage(messages.saveFailed),
        finished ? intl.formatMessage(messages.alreadyClosed) : undefined,
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <JobUrgentField
        urgent={urgent}
        filePath={file?.path}
        disabled={disabled || save.isPending}
        onUrgentChange={(next) => save.mutate(next)}
      />
    </WithFailureNotice>
  );
}
