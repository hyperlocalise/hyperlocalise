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

import Link from "next/link";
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

/**
 * `JobOpenQueriesNotice` with the open queries on a task's languages. Hidden when
 * there are none, or when the person cannot read the project's queries.
 */
export function WorkspaceJobOpenQueriesNotice({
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
      const totals = await Promise.all(
        targetLocales.map(async (locale) => {
          const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
            view: "all_open",
            locale,
            limit: 1,
          });
          return body.total;
        }),
      );
      return totals.reduce((sum, total) => sum + total, 0);
    },
  });

  const count = openQueries.data ?? 0;
  if (count === 0) {
    return null;
  }

  return (
    <JobOpenQueriesNotice
      count={count}
      targetLocales={targetLocales}
      renderQueriesLink={(props) => (
        <Link href={buildProjectPath(organizationSlug, projectId, "issue-sheet")} {...props} />
      )}
    />
  );
}
