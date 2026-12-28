"use client";

import type { ComponentProps } from "react";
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

import { WORKSPACE_ROLE_ICONS } from "@/components/role-icons/role-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TaskAudienceChoices } from "@/packages/jobs/completing-jobs/task-audience-list";
import {
  TaskAudienceDialog,
  type TaskAudience,
} from "@/packages/jobs/completing-jobs/task-audience-dialog";
import { taskAudienceDialogMessages as messages } from "@/packages/jobs/completing-jobs/task-audience-dialog.messages";

/**
 * A manager changes who a task is for: one person, the first of some people and teams to claim
 * it, or one of them picked automatically (docs/adr/2026-12-05-task-audiences-design.md).
 */
export function WorkspaceTaskAudienceDialog({
  open,
  onOpenChange,
  organizationSlug,
  jobId,
  locales,
  initial,
  queryKey,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  jobId: string;
  /** The languages of the job. */
  locales?: readonly string[];
  initial: ComponentProps<typeof TaskAudienceDialog>["initial"];
  queryKey: readonly unknown[];
  /** Runs once the page has the new audience. */
  onSaved: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: tokenLoading } = useGoSvcClient();
  const failure = useFailureNotice();

  const choicesQuery = useQuery({
    queryKey: ["task-audience-options", organizationSlug] as const,
    enabled: open && !tokenLoading,
    queryFn: async (): Promise<TaskAudienceChoices> => {
      const [members, teams] = await Promise.all([
        goSvcClient.member.list(organizationSlug),
        goSvcClient.team.list(organizationSlug),
      ]);
      return {
        people: members.members
          .filter((member) => member.status === "active")
          .map((member) => ({
            id: member.userId,
            name: member.displayName || member.email,
            email: member.email,
            userId: member.userId,
            avatarUrl: member.avatarUrl,
            isCurrentUser: member.isCurrentUser,
            languages: member.languages,
            workload: member.workload,
            availability: member.availability,
          })),
        teams: teams.teams.map(({ id, name, memberCount, languages }) => ({
          id,
          name,
          memberCount,
          languages,
        })),
      };
    },
  });

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: ({ mode, strategy, assignees, claimWithinHours }: TaskAudience) =>
      goSvcClient.job.setAudience(organizationSlug, jobId, {
        mode,
        ...(strategy ? { strategy } : {}),
        assignees: assignees.map(({ kind, id, roles }) =>
          kind === "user" ? { kind, userId: id, roles } : { kind, teamId: id, roles },
        ),
        claimWithinHours,
      }),
    onSuccess: async () => {
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      onSaved();
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  return (
    <TaskAudienceDialog
      open={open}
      onOpenChange={onOpenChange}
      initial={initial}
      choices={choicesQuery.data}
      locales={locales}
      choicesLoading={choicesQuery.isPending}
      choicesFailed={choicesQuery.isError}
      roleIcons={WORKSPACE_ROLE_ICONS}
      pending={save.isPending}
      failure={failure.notice}
      onSave={save.mutate}
    />
  );
}
