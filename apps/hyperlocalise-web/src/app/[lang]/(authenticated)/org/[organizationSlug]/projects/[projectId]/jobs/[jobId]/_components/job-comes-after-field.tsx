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
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { type DoneMarkState, useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { type FailureNoticeState, useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { GoSvcTaskAfter, GoSvcTaskAfterCandidate } from "@/lib/go-svc/go-svc-job-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { buildJobDetailHref } from "../../../../../jobs/_components/jobs-view-helpers";
import { jobComesAfterFieldMessages as messages } from "./job-comes-after-field.messages";
import { jobDetailTaskLayoutFromRecord } from "./job-detail-layout-helpers";
import type { JobDetailRecord } from "./job-detail-types";

const NONE_VALUE = "__none__";

/** What a manager needs to change the task a task comes after. */
export type JobComesAfterFieldEditing = {
  /** The task whose earlier task is changed. */
  jobId: string;
  /** The task page's query, updated with the saved status and earlier task. */
  queryKey: readonly unknown[];
  disabled?: boolean;
};

/**
 * The task this one comes after, as a link, with a note while this task still waits for it.
 * The earlier task is in the same project. With `editing`, a manager picks another open task of
 * the project, or none, from a list.
 */
export function JobComesAfterField({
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
  editing?: JobComesAfterFieldEditing;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const { client: goSvcClient } = useGoSvcClient();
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

  return (
    <Rows tagName="span" data-testid="job-comes-after-field" spacing="0.5u" minWidth="0">
      <Row tagName="span" spacing="1u" alignY="center">
        {!afterJobId ? (
          <Text tagName="span" tone="subtle" size="inherit">
            {intl.formatMessage(messages.none)}
          </Text>
        ) : href ? (
          <Link href={href} className="truncate underline underline-offset-2">
            {title}
          </Link>
        ) : (
          <Text tagName="span" lineClamp={1} size="inherit">
            {title}
          </Text>
        )}
        {editing ? (
          <JobComesAfterPicker
            organizationSlug={organizationSlug}
            afterJobId={afterJobId}
            editing={editing}
            failure={failure}
            done={done}
          />
        ) : null}
        {done.markAt()}
      </Row>
      {waiting && afterJobId ? (
        <Text tagName="span" size="xsmall" tone="subtle">
          {intl.formatMessage(messages.waiting)}
        </Text>
      ) : null}
      {failure.notice}
    </Rows>
  );
}

function candidateLabel(candidate: GoSvcTaskAfterCandidate) {
  const title = candidate.title?.trim();
  return title ? title : candidate.id;
}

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

/** The list a manager picks the earlier task from: the project's open tasks, or none. */
function JobComesAfterPicker({
  organizationSlug,
  afterJobId,
  editing,
  failure,
  done,
}: {
  organizationSlug: string;
  afterJobId: string | null;
  editing: JobComesAfterFieldEditing;
  failure: FailureNoticeState;
  done: DoneMarkState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [open, setOpen] = useState(false);
  const { jobId, queryKey } = editing;

  const candidates = useQuery({
    queryKey: ["job-after-candidates", organizationSlug, jobId] as const,
    queryFn: async () => (await goSvcClient.job.afterCandidates(organizationSlug, jobId)).jobs,
    enabled: open,
  });

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextAfterJobId: string | null) =>
      (await goSvcClient.job.setAfter(organizationSlug, jobId, { afterJobId: nextAfterJobId })).job,
    onSuccess: async (job: GoSvcTaskAfter) => {
      queryClient.setQueryData(queryKey, (current: unknown) =>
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

  const choose = (nextAfterJobId: string | null) => {
    setOpen(false);
    if (nextAfterJobId === afterJobId) return;
    save.mutate(nextAfterJobId);
  };
  const jobs = candidates.data ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={editing.disabled || save.isPending}
          />
        }
      >
        <VisuallyHidden>{intl.formatMessage(messages.pickerAria)} </VisuallyHidden>
        {afterJobId ? (
          <FormattedMessage {...messages.change} />
        ) : (
          <FormattedMessage {...messages.set} />
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        width="lg"
        padding="0"
        sideOffset={4}
        data-testid="job-comes-after-picker"
      >
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value={NONE_VALUE}
                checked={afterJobId == null}
                onSelect={() => choose(null)}
              >
                {intl.formatMessage(messages.noneOption)}
              </CommandItem>
            </CommandGroup>
            {jobs.length > 0 ? (
              <>
                <CommandSeparator />
                <CommandGroup heading={intl.formatMessage(messages.tasksGroup)}>
                  <CommandItems
                    items={jobs}
                    search={(candidate) => ({
                      label: candidateLabel(candidate),
                      keywords: candidate.targetLocales,
                    })}
                  >
                    {(candidate) => {
                      const label = candidateLabel(candidate);
                      return (
                        <CommandItem
                          key={candidate.id}
                          value={candidate.id}
                          checked={afterJobId === candidate.id}
                          onSelect={() => choose(candidate.id)}
                        >
                          <Text
                            tagName="span"
                            minWidth="0"
                            flexSize="grow"
                            lineClamp={1}
                            size="inherit"
                          >
                            <Text tagName="span" display="block" lineClamp={1} size="inherit">
                              {label}
                            </Text>
                            {candidate.targetLocales.length > 0 ? (
                              <Text
                                tagName="span"
                                display="block"
                                lineClamp={1}
                                size="xsmall"
                                tone="subtle"
                              >
                                {intl.formatList(candidate.targetLocales, { type: "unit" })}
                              </Text>
                            ) : null}
                          </Text>
                        </CommandItem>
                      );
                    }}
                  </CommandItems>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
          <CommandEmpty>
            {candidates.isLoading ? (
              <FormattedMessage {...messages.loading} />
            ) : (
              <FormattedMessage {...messages.empty} />
            )}
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
