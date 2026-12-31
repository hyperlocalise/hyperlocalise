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
import { useQuery } from "@tanstack/react-query";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { JobPlanFilters } from "@/packages/jobs/tracking-jobs/job-plan-categories";
import type { JobPlanFilter } from "@/packages/jobs/tracking-jobs/job-plan-filter";

import { getJobTargetLocaleIds, type JobRow } from "./job-row";

/**
 * The filters by language, person, due date and progress above a list of jobs, with the languages and people
 * to choose from. Those load when somebody opens the field, or when a link already filters by them.
 */
export function useJobPlanFilters({
  organizationSlug,
  value,
  onChange,
  project,
  jobs,
  offersPeople,
  offersProgress,
}: {
  organizationSlug: string;
  value: JobPlanFilter;
  onChange: (value: JobPlanFilter) => void;
  /** Set on a project's page, whose languages are the ones to choose from. */
  project?: { targetLocales: readonly string[]; isLoading: boolean };
  /** The loaded jobs. Theirs are the only known languages of a TMS. */
  jobs: readonly JobRow[];
  offersPeople: boolean;
  offersProgress: boolean;
}): JobPlanFilters {
  const { client } = useGoSvcClient();
  const session = useOptionalAppShellSession();
  const [opened, setOpened] = useState({ languages: false, people: false });

  const projects = useQuery({
    queryKey: ["translation-projects", organizationSlug, "languages"],
    queryFn: async () => {
      const { projects: all } = await client.project.list(organizationSlug);
      return [...new Set(all.flatMap(({ targetLocales }) => targetLocales))];
    },
    enabled: !project && opened.languages,
    retry: false,
  });
  const members = useQuery({
    queryKey: ["org-members", organizationSlug, "job-filters"],
    queryFn: () => client.member.list(organizationSlug),
    enabled: offersPeople && (opened.people || value.assignees.length > 0),
    staleTime: 60_000,
    retry: false,
  });

  return {
    value,
    onChange,
    offersProgress,
    languages: {
      list: [
        ...new Set([
          ...(project?.targetLocales ?? projects.data ?? []),
          ...jobs.flatMap((job) => getJobTargetLocaleIds(job)),
        ]),
      ],
      isLoading: project?.isLoading ?? projects.isLoading,
      onOpen: () => setOpened((before) => ({ ...before, languages: true })),
    },
    people: offersPeople
      ? {
          // Only people who are here now. Someone invited has no jobs yet.
          list: (members.data?.members ?? []).flatMap(
            ({ userId, displayName, avatarUrl, status }) =>
              userId && status === "active" ? [{ userId, name: displayName, avatarUrl }] : [],
          ),
          currentUserId: session?.currentUser.id,
          isLoading: members.isLoading,
          failed: members.isError,
          onRetry: () => void members.refetch(),
          onOpen: () => setOpened((before) => ({ ...before, people: true })),
        }
      : undefined,
  };
}
