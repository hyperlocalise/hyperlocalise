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
import { type Query, type QueryKey, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useIntl } from "react-intl";

import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { isProviderQuery, keepAnswers, SavedAnswers } from "@/lib/harmonia/saved-answers";
import { useListChanges } from "@/lib/harmonia/use-list-changes";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { parseProjectRoute } from "./navigation-config";

/** What a page shows of a project's files, and reads again when they change. */
const FILE_QUERIES = [
  "project-files",
  "project-file-progress",
  "project-locale-progress",
  "project-source-changes",
];

/**
 * Keeps the workspace's project and file lists ready and current, for every page at once: they show
 * what an earlier visit loaded, and load again when Harmonia says that they changed. It does nothing
 * in a workspace without Harmonia, where the pages read as they always did.
 */
export function SyncedLists({ organizationSlug }: { organizationSlug: string }) {
  const queryClient = useQueryClient();
  const reads = useHarmoniaReads();
  const uiLocale = useIntl().locale;
  const projectId = parseProjectRoute(usePathname())?.projectId;

  useEffect(() => {
    if (!reads) return;
    return keepAnswers({
      queryClient,
      answers: new SavedAnswers(reads.owner),
      organizationSlug,
      uiLocale,
    });
  }, [organizationSlug, queryClient, reads, uiLocale]);

  const readAgain = async (queryKey: QueryKey) => {
    const queries = {
      queryKey,
      predicate: (query: Query) => !isProviderQuery(query.queryKey),
    };
    // A read that is under way may have missed the change, so it finishes and another follows.
    const wasReading = queryClient.isFetching(queries) > 0;
    await queryClient.invalidateQueries(queries, { cancelRefetch: false });
    if (wasReading) await queryClient.invalidateQueries(queries, { cancelRefetch: false });
  };
  useListChanges({
    list: "projects",
    onChange: () =>
      Promise.all([
        readAgain(["translation-projects", organizationSlug]),
        readAgain(["translation-project", organizationSlug]),
      ]),
  });
  useListChanges({
    list: "files",
    projectId,
    enabled: projectId !== undefined && parseProviderProjectId(projectId) === null,
    onChange: () =>
      Promise.all(FILE_QUERIES.map((root) => readAgain([root, organizationSlug, projectId]))),
  });

  return null;
}
