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
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TaskAudienceChoices } from "@/packages/jobs/completing-jobs/task-audience-list";
import type { StepAssigneeOptions } from "@/packages/jobs/setting-up-job-templates/step-assignment-fields";

const NO_CHOICES: TaskAudienceChoices = { people: [], teams: [] };

/** Active members and every team, vendor teams included, for job template step pickers. */
export function useJobTemplateAssigneeOptions(
  organizationSlug: string,
  enabled: boolean,
): StepAssigneeOptions {
  const { client, loading } = useGoSvcClient();
  const query = useQuery({
    queryKey: ["job-template-assignee-options", organizationSlug] as const,
    enabled: enabled && !loading,
    queryFn: async (): Promise<TaskAudienceChoices> => {
      const [members, teams] = await Promise.all([
        client.member.list(organizationSlug),
        client.team.list(organizationSlug),
      ]);
      return {
        people: members.members
          .filter((member) => member.status === "active")
          .map((member) => ({
            id: member.workosUserId,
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
  return useMemo(
    () => ({
      choices: query.data ?? NO_CHOICES,
      loading: query.isPending,
      failed: query.isError,
    }),
    [query.data, query.isPending, query.isError],
  );
}
