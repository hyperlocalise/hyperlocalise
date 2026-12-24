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
import { UrgentIcon } from "@/components/ui/app-icons";
import { PropertyPill } from "@/components/ui/property-menu";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { urgentBadgeMessages } from "../../../../../jobs/_components/urgent-badge.messages";
import type { JobDetailRecord } from "./job-detail-types";
import { jobUrgentFieldMessages as messages } from "./job-urgent-field.messages";

/** Marks a job as urgent or not, or with `file` only that file of it. */
export function JobUrgentField({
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
  const label = file
    ? intl.formatMessage(urgent ? messages.unmarkFileAria : messages.markFileAria, {
        file: file.path,
      })
    : urgent
      ? intl.formatMessage(messages.unmarkAria)
      : undefined;

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <PropertyPill
        icon={
          urgent ? (
            <UrgentIcon aria-hidden weight="fill" className="text-warning" />
          ) : (
            <UrgentIcon aria-hidden />
          )
        }
        empty={!urgent}
        aria-label={label}
        disabled={disabled || save.isPending}
        onClick={() => save.mutate(!urgent)}
      >
        {intl.formatMessage(urgent ? urgentBadgeMessages.urgent : messages.mark)}
      </PropertyPill>
    </WithFailureNotice>
  );
}
