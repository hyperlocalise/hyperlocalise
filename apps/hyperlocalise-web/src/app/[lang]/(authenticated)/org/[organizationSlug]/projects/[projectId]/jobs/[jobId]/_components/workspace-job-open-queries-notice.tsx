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

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery } from "@tanstack/react-query";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JobOpenQueriesNotice } from "@/packages/jobs/completing-jobs/job-open-queries-notice";

export function jobOpenQueriesQueryKey(
  organizationSlug: string,
  projectId: string,
  targetLocales: readonly string[],
) {
  return ["job-open-queries", organizationSlug, projectId, [...targetLocales].sort()] as const;
}

/** How many of the open queries a page names. */
const LISTED_QUERIES = 5;

/** The open queries on a task's languages. None for someone who cannot read the project's queries. */
export function useJobOpenQueries({
  organizationSlug,
  projectId,
  targetLocales,
}: {
  organizationSlug: string;
  projectId: string;
  targetLocales: readonly string[];
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const openQueries = useQuery({
    queryKey: jobOpenQueriesQueryKey(organizationSlug, projectId, targetLocales),
    enabled: targetLocales.length > 0,
    retry: false,
    queryFn: async () => {
      // One request, because a query for all languages is in the list of each.
      const { total, issues } = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
        view: "all_open",
        locale: [...targetLocales],
        limit: LISTED_QUERIES,
      });
      return { total, queries: issues };
    },
  });
  return openQueries.data ?? { total: 0, queries: [] };
}

/** `JobOpenQueriesNotice` with the open queries on a task's languages. Hidden when there are none. */
export function WorkspaceJobOpenQueriesNotice({
  organizationSlug,
  projectId,
  targetLocales,
}: {
  organizationSlug: string;
  projectId: string;
  targetLocales: readonly string[];
}) {
  const { total } = useJobOpenQueries({ organizationSlug, projectId, targetLocales });
  if (total === 0) {
    return null;
  }

  return (
    <JobOpenQueriesNotice
      count={total}
      targetLocales={targetLocales}
      renderQueriesLink={(props) => (
        <OrgNavLink
          href={buildProjectPath(organizationSlug, projectId, "issue-sheet")}
          {...props}
        />
      )}
    />
  );
}
