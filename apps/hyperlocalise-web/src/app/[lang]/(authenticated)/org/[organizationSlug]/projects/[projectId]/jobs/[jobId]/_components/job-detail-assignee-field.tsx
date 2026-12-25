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
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { IssueAssigneeMenu } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-menu";
import type { AssignableIssueMember } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/use-assignable-issue-members";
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
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { apiClient } from "@/lib/api-client-instance";
import { readApiError } from "@/lib/api-error";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";
import type { ExternalTmsProjectMemberMetadata } from "@/lib/providers/jobs/tms-provider-types";
import { cn } from "@/lib/primitives/cn";

import { JobAssigneeOverflowLabel } from "@/packages/jobs/editing-jobs/job-assignee-overflow-label";
import { getAssigneeOverflowParts } from "@/packages/jobs/editing-jobs/job-assignee-overflow";
import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { jobDetailAssigneeFieldMessages as messages } from "./job-detail-assignee-field.messages";

function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

type AssignableOwners = {
  members: AssignableIssueMember[];
  /** Vendor teams an open or waiting task on a file can be given to. */
  teams?: { id: string; name: string }[];
};

export function NativeJobOwnerField({
  organizationSlug,
  jobId,
  ownerUserId,
  ownerTeamId = null,
  assigneeType,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  ownerUserId: string | null;
  /** The vendor team the task was given to, if any. */
  ownerTeamId?: string | null;
  assigneeType?: "user" | "agent" | null;
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();

  // Who this job can be given to: any active member for a task on a file, a vendor included;
  // for any other job, the people who can open its project.
  const { client: goSvcClient } = useGoSvcClient();
  const membersQuery = useQuery({
    queryKey: ["job-assignable-owners", organizationSlug, jobId] as const,
    queryFn: async () => {
      try {
        return (await goSvcClient.job.assignableOwners<AssignableIssueMember>(
          organizationSlug,
          jobId,
        )) as AssignableOwners;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });
  const members = membersQuery.data?.members ?? [];
  const teams = membersQuery.data?.teams ?? [];

  const saveOwner = useMutation({
    onMutate: failure.clear,
    mutationFn: async (next: { ownerUserId: string | null } | { ownerTeamId: string }) => {
      if ("ownerTeamId" in next) {
        const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$patch({
          param: { organizationSlug, jobId },
          json: { ownerTeamId: next.ownerTeamId },
        });
        if (response.status !== 200) {
          throw new Error(await readApiError(response, intl.formatMessage(messages.saveFailed)));
        }
        return (await response.json()).job;
      }
      const nextOwnerUserId = next.ownerUserId;
      const member =
        nextOwnerUserId == null
          ? null
          : (members.find((item) => item.userId === nextOwnerUserId) ?? null);
      const ownerWorkosUserId = member?.workosUserId ?? null;
      if (nextOwnerUserId && !ownerWorkosUserId) {
        throw new Error(intl.formatMessage(messages.saveFailed));
      }

      const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$patch({
        param: { organizationSlug, jobId },
        json: { ownerWorkosUserId },
      });
      if (response.status !== 200) {
        throw new Error(await readApiError(response, intl.formatMessage(messages.saveFailed)));
      }
      const body = await response.json();
      return body.job;
    },
    onSuccess: async (job) => {
      queryClient.setQueryData(queryKey, (current: unknown) => {
        if (!current || typeof current !== "object" || Array.isArray(current)) {
          return job;
        }
        return {
          ...current,
          ownerUserId: job.ownerUserId,
          ownerTeamId: job.ownerTeamId,
          assigneeType: job.assigneeType,
        };
      });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <IssueAssigneeMenu
        value={assigneeType === "agent" ? "agent" : ownerUserId}
        members={members}
        onChange={(next) => saveOwner.mutate({ ownerUserId: next })}
        teams={teams}
        selectedTeamId={ownerTeamId}
        // The team's name comes with the list; until then a task the team holds is not unassigned.
        unassignedLabel={
          ownerTeamId && membersQuery.isLoading ? intl.formatMessage(messages.loading) : undefined
        }
        onSelectTeam={(teamId) => saveOwner.mutate({ ownerTeamId: teamId })}
        disabled={disabled || saveOwner.isPending}
        isLoading={membersQuery.isLoading}
        currentIcon={assigneeType === "agent" ? <UnicornIcon className="size-4" /> : undefined}
        currentLabel={
          assigneeType === "agent"
            ? intl.formatMessage(jobActivityViewMessages.agentName)
            : intl.formatMessage(messages.unassigned)
        }
      />
    </WithFailureNotice>
  );
}

/**
 * A vendor team manager's owner field on a task given to their team: they hand it to a person in
 * the team or back to the team (`team-task.ts`). The people listed are the team's.
 */
export function TeamTaskHandOutField({
  organizationSlug,
  jobId,
  ownerUserId,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  jobId: string;
  ownerUserId: string | null;
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const membersQuery = useQuery({
    queryKey: ["job-assignable-owners", organizationSlug, jobId] as const,
    queryFn: async () => {
      try {
        return await goSvcClient.job.assignableOwners<AssignableIssueMember>(
          organizationSlug,
          jobId,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const handOut = useMutation({
    onMutate: failure.clear,
    mutationFn: async (nextOwnerUserId: string | null) => {
      try {
        await goSvcClient.job.handOut(organizationSlug, jobId, { ownerUserId: nextOwnerUserId });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async () => {
      // Owning the task, or no longer owning it, changes what the page offers.
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: async (error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
      // The task may have been finished or taken from the team, or the person may have left it.
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({
        queryKey: ["job-assignable-owners", organizationSlug, jobId],
      });
    },
  });

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <IssueAssigneeMenu
        value={ownerUserId}
        members={membersQuery.data?.members ?? []}
        onChange={(next) => handOut.mutate(next)}
        disabled={disabled || handOut.isPending}
        isLoading={membersQuery.isLoading}
        unassignedLabel={intl.formatMessage(messages.notHandedOut)}
        currentLabel={intl.formatMessage(
          membersQuery.isLoading ? messages.loading : messages.outsideTeam,
        )}
      />
    </WithFailureNotice>
  );
}

export function CrowdinJobAssigneesField({
  organizationSlug,
  encodedJobId,
  projectId,
  selectedExternalUserIds,
  fallbackLabels,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  encodedJobId: string;
  projectId: string;
  selectedExternalUserIds: string[];
  fallbackLabels: string[];
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [open, setOpen] = useState(false);
  const [draftSelectedIds, setDraftSelectedIds] = useState(selectedExternalUserIds);
  const draftSelectedIdsRef = useRef(selectedExternalUserIds);
  const selectedExternalUserIdsRef = useRef(selectedExternalUserIds);
  const saveInFlightRef = useRef(false);
  const queuedSelectedIdsRef = useRef<string[] | null>(null);
  selectedExternalUserIdsRef.current = selectedExternalUserIds;

  const membersQuery = useQuery({
    queryKey: ["tms-project-members", organizationSlug, projectId, "job-detail"],
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.listProjectMembers<ExternalTmsProjectMemberMetadata>(
          organizationSlug,
          projectId,
        );
        return body.members;
      } catch (error) {
        throw new Error(intl.formatMessage(messages.loadMembersFailed), { cause: error });
      }
    },
  });

  const saveAssignees = useMutation({
    onMutate: failure.clear,
    mutationFn: async (assigneeExternalUserIds: string[]) => {
      try {
        const body = await goSvcClient.tms.updateJob<TmsProviderLiveJobDetail>(
          organizationSlug,
          encodedJobId,
          { assigneeExternalUserIds },
        );
        return body.job;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (job) => {
      queryClient.setQueryData(queryKey, (current: unknown) => {
        if (!current || typeof current !== "object" || Array.isArray(current)) {
          return job;
        }
        const currentJob = current as {
          externalAssignedUsers?: string[] | null;
          externalProviderPayload?: Record<string, unknown>;
        };
        return {
          ...currentJob,
          externalAssignedUsers: job.externalAssignedUsers ?? currentJob.externalAssignedUsers,
          externalProviderPayload: {
            ...currentJob.externalProviderPayload,
            ...job.externalProviderPayload,
          },
        };
      });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  useEffect(() => {
    if (!saveInFlightRef.current && queuedSelectedIdsRef.current == null) {
      draftSelectedIdsRef.current = selectedExternalUserIds;
      setDraftSelectedIds(selectedExternalUserIds);
    }
  }, [selectedExternalUserIds]);

  const persistAssignees = (next: string[]) => {
    draftSelectedIdsRef.current = next;
    setDraftSelectedIds(next);
    if (saveInFlightRef.current) {
      queuedSelectedIdsRef.current = next;
      return;
    }
    saveInFlightRef.current = true;
    saveAssignees.mutate(next, {
      onSettled: (_data, error) => {
        saveInFlightRef.current = false;
        const queued = queuedSelectedIdsRef.current;
        queuedSelectedIdsRef.current = null;
        if (queued) {
          persistAssignees(queued);
          return;
        }
        if (error) {
          draftSelectedIdsRef.current = selectedExternalUserIdsRef.current;
          setDraftSelectedIds(selectedExternalUserIdsRef.current);
        }
      },
    });
  };

  const members = membersQuery.data ?? [];
  const selectedSet = useMemo(() => new Set(draftSelectedIds), [draftSelectedIds]);
  const selectedLabels = useMemo(() => {
    // Without the member list nobody can be called unmatched yet: show Crowdin's own names.
    if (!membersQuery.data) {
      return fallbackLabels;
    }
    const membersById = new Map(
      membersQuery.data.map((member) => [member.externalUserId, member] as const),
    );
    return draftSelectedIds.map((externalUserId) => {
      const member = membersById.get(externalUserId);
      if (member) {
        return member.displayName || member.username;
      }
      // Crowdin lists a task's names and ids in the same order.
      const name = fallbackLabels[selectedExternalUserIds.indexOf(externalUserId)];
      return intl.formatMessage(messages.unmatchedAssignee, { name: name ?? externalUserId });
    });
  }, [draftSelectedIds, fallbackLabels, intl, membersQuery.data, selectedExternalUserIds]);

  const emptyLabel = intl.formatMessage(messages.selectedCount, { count: 0 });
  const { fullLabel } = getAssigneeOverflowParts(selectedLabels);
  const triggerAria =
    selectedLabels.length > 0
      ? intl.formatMessage(messages.triggerAriaWithNames, { names: fullLabel })
      : intl.formatMessage(messages.triggerAria);

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"

              disabled={disabled || saveAssignees.isPending || membersQuery.isLoading}
              width="full"
              align="between"
              weight="regular"
              height="content"
              flushStart
            />
          }
        >
          {/* Names everyone, where the visible text shortens the list to "Ada +4". */}
          <VisuallyHidden>{triggerAria}</VisuallyHidden>
          <Text
            tagName="span"
            minWidth="0"
            flexSize="grow"
            alignment="start"
            size="small"
            aria-hidden={selectedLabels.length > 0 ? true : undefined}
          >
            <JobAssigneeOverflowLabel labels={selectedLabels} emptyLabel={emptyLabel} />
          </Text>
          <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" width="lg" padding="0" sideOffset={4}>
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
            <CommandList>
              <CommandGroup>
                <CommandItem
                  value="clear-all"
                  onSelect={() => {
                    persistAssignees([]);
                    setOpen(false);
                  }}
                >
                  <FormattedMessage {...messages.clearAll} />
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup>
                <CommandItems
                  items={members}
                  search={(member) => ({
                    label: member.displayName || member.username,
                    keywords: member.role ? [member.username, member.role] : [member.username],
                  })}
                >
                  {(member) => {
                    const label = member.displayName || member.username;
                    const checked = selectedSet.has(member.externalUserId);
                    return (
                      <CommandItem
                        key={member.externalUserId}
                        value={member.externalUserId}
                        checked={checked}
                        onSelect={() => {
                          const next = toggleValue(
                            draftSelectedIdsRef.current,
                            member.externalUserId,
                          );
                          persistAssignees(next);
                        }}
                      >
                        <span
                          className={cn(
                            "size-3.5 shrink-0 rounded-sm border border-border",
                            checked && "bg-primary-solid border-primary",
                          )}
                          aria-hidden
                        />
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
                          {member.role ? (
                            <Text
                              tagName="span"
                              display="block"
                              lineClamp={1}
                              size="xsmall"
                              tone="subtle"
                            >
                              {member.username} · {member.role}
                            </Text>
                          ) : (
                            <Text
                              tagName="span"
                              display="block"
                              lineClamp={1}
                              size="xsmall"
                              tone="subtle"
                            >
                              {member.username}
                            </Text>
                          )}
                        </Text>
                      </CommandItem>
                    );
                  }}
                </CommandItems>
              </CommandGroup>
            </CommandList>
            <CommandEmpty>
              {membersQuery.isLoading ? (
                <FormattedMessage {...messages.loading} />
              ) : (
                <FormattedMessage {...messages.empty} />
              )}
            </CommandEmpty>
          </Command>
        </PopoverContent>
      </Popover>
    </WithFailureNotice>
  );
}
