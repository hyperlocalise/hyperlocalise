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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { JobDueDateInput } from "@/packages/jobs/editing-jobs/job-due-date-input";
import { jobDueDateInputMessages as messages } from "@/packages/jobs/editing-jobs/job-due-date-input.messages";

/**
 * A Crowdin task's deadline, saved in Crowdin. It can be moved but not removed: Crowdin does not
 * document a way to clear one.
 */
export function CrowdinJobDueDateField({
  organizationSlug,
  encodedJobId,
  dueDate,
  closed,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  encodedJobId: string;
  dueDate: string | null;
  closed?: boolean;
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();

  const saveDueDate = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextDueDate: string) => {
      try {
        const body = await goSvcClient.tms.updateJob<{ externalDueDate: string | null }>(
          organizationSlug,
          encodedJobId,
          { dueDate: nextDueDate },
        );
        return body.job;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (job) => {
      queryClient.setQueryData(queryKey, (current: unknown) =>
        current && typeof current === "object"
          ? { ...current, externalDueDate: job.externalDueDate }
          : job,
      );
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <JobDueDateInput
        dueAt={dueDate}
        closed={closed}
        disabled={disabled || saveDueDate.isPending}
        onSave={(nextDueDate) => saveDueDate.mutate(nextDueDate)}
      />
    </WithFailureNotice>
  );
}
