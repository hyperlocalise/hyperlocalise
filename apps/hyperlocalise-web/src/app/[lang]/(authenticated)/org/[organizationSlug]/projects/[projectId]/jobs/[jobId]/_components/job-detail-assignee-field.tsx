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

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { IssueAssigneeMenu } from "@/packages/queries/tracking-queries/issue-assignee-menu";
import type { AssignableIssueMember } from "@/packages/queries/tracking-queries/issue-assignee-options";
import type { TeamChoice } from "@/packages/workspace/choosing-people/person-choice";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { apiClient } from "@/lib/api-client-instance";
import { readApiError } from "@/lib/api-error";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { jobAssigneesFieldMessages as assigneesMessages } from "@/packages/jobs/editing-jobs/job-assignees-field.messages";
import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { jobDetailAssigneeFieldMessages as messages } from "./job-detail-assignee-field.messages";

type AssignableOwners = {
  members: AssignableIssueMember[];
  /** Vendor teams an open or waiting task on a file can be given to. */
  teams?: TeamChoice[];
};

export function NativeJobOwnerField({
  organizationSlug,
  jobId,
  locales,
  ownerUserId,
  ownerTeamId = null,
  assigneeType,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  /** The languages of the job. */
  locales?: readonly string[];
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
          throw new Error(
            await readApiError(response, intl.formatMessage(assigneesMessages.saveFailed)),
          );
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
        throw new Error(intl.formatMessage(assigneesMessages.saveFailed));
      }

      const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$patch({
        param: { organizationSlug, jobId },
        json: { ownerWorkosUserId },
      });
      if (response.status !== 200) {
        throw new Error(
          await readApiError(response, intl.formatMessage(assigneesMessages.saveFailed)),
        );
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
    onError: (error) => failure.show(intl.formatMessage(assigneesMessages.saveFailed), error),
  });

  return (
    <WithFailureNotice notice={failure.notice} done={done.markAt()}>
      <IssueAssigneeMenu
        value={assigneeType === "agent" ? "agent" : ownerUserId}
        members={members}
        locales={locales}
        onChange={(next) => saveOwner.mutate({ ownerUserId: next })}
        teams={teams}
        selectedTeamId={ownerTeamId}
        // The team's name comes with the list; until then a task the team holds is not unassigned.
        unassignedLabel={
          ownerTeamId && membersQuery.isLoading
            ? intl.formatMessage(assigneesMessages.loading)
            : undefined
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
  locales,
  ownerUserId,
  queryKey,
  disabled = false,
}: {
  organizationSlug: string;
  jobId: string;
  /** The languages of the job. */
  locales?: readonly string[];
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
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(assigneesMessages.saveFailed)),
          {
            cause: error,
          },
        );
      }
    },
    onSuccess: async () => {
      // Owning the task, or no longer owning it, changes what the page offers.
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: async (error) => {
      failure.show(intl.formatMessage(assigneesMessages.saveFailed), error);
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
        locales={locales}
        onChange={(next) => handOut.mutate(next)}
        disabled={disabled || handOut.isPending}
        isLoading={membersQuery.isLoading}
        unassignedLabel={intl.formatMessage(messages.notHandedOut)}
        currentLabel={intl.formatMessage(
          membersQuery.isLoading ? assigneesMessages.loading : messages.outsideTeam,
        )}
      />
    </WithFailureNotice>
  );
}
