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
const FILE_QUERIES = ["project-files", "project-source-changes"];
/** What a page, or the editor, shows of how much is translated. */
const PROGRESS_QUERIES = ["project-file-progress", "project-locale-progress"];

/** What a page shows of tasks. Harmonia reports the progress of a running one by itself. */
const TASK_QUERIES = ["jobs", "job", "project-overview-jobs"];
/** What a page shows of guidelines, and of the projects they apply to. */
const GUIDELINE_QUERIES = [
  "guideline-documents",
  "guideline-document-assignments",
  "guideline-document",
  "content-editor-guidance",
  "guideline-sheet-live-documents",
  "guideline-sheet-document",
];

/**
 * Keeps the workspace's lists of projects, files, tasks and guidelines, and the progress of files, ready and current, for every
 * page at once: they show what an earlier visit loaded, and load again when Harmonia says that they
 * changed. It does nothing in a workspace without Harmonia, where the pages read as they always did.
 */
export function SyncedLists({
  organizationSlug,
  isVendor = false,
}: {
  organizationSlug: string;
  /** A vendor has their own tasks, and none of the other lists. */
  isVendor?: boolean;
}) {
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

  const readAgain = async (
    queryKey: QueryKey,
    predicate: (query: Query) => boolean = (query) => !isProviderQuery(query.queryKey),
  ) => {
    const queries = { queryKey, predicate };
    // A read that is under way may have missed the change, so it finishes and another follows.
    const wasReading = queryClient.isFetching(queries) > 0;
    await queryClient.invalidateQueries(queries, { cancelRefetch: false });
    if (wasReading) await queryClient.invalidateQueries(queries, { cancelRefetch: false });
  };
  useListChanges({
    list: "projects",
    enabled: !isVendor,
    onChange: () =>
      Promise.all([
        readAgain(["translation-projects", organizationSlug]),
        readAgain(["translation-project", organizationSlug]),
        readAgain(["guideline-assignment-projects", organizationSlug]),
      ]),
  });
  const hasNativeProject =
    !isVendor && projectId !== undefined && parseProviderProjectId(projectId) === null;
  useListChanges({
    list: "files",
    projectId,
    enabled: hasNativeProject,
    onChange: () =>
      Promise.all(FILE_QUERIES.map((root) => readAgain([root, organizationSlug, projectId]))),
  });
  useListChanges({
    list: "progress",
    projectId,
    enabled: hasNativeProject,
    onChange: () =>
      Promise.all(PROGRESS_QUERIES.map((root) => readAgain([root, organizationSlug, projectId]))),
  });
  useListChanges({
    list: isVendor ? "person-tasks" : "tasks",
    onChange: () => Promise.all(TASK_QUERIES.map((root) => readAgain([root, organizationSlug]))),
  });
  useListChanges({
    list: "guidelines",
    enabled: !isVendor,
    // A project of another system has its guidelines here all the same.
    onChange: () =>
      Promise.all(GUIDELINE_QUERIES.map((root) => readAgain([root, organizationSlug], () => true))),
  });

  return null;
}
