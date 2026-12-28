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
import {
  isProviderQuery,
  isRefused,
  keepAnswers,
  SavedAnswers,
} from "@/lib/harmonia/saved-answers";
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

  /** Rejects when a list that a page shows could not be read. */
  const readAgain = async (
    queryKey: QueryKey,
    liveSince: number | undefined,
    isIncluded: (query: Query) => boolean = (query) => !isProviderQuery(query.queryKey),
  ) => {
    const isDue = ({ state }: Query) => liveSince === undefined || state.dataUpdatedAt <= liveSince;
    const queries = { queryKey, predicate: (query: Query) => isIncluded(query) && isDue(query) };
    // A read that is under way may have missed the change, so it finishes and another follows.
    const wasReading = queryClient.isFetching(queries) > 0;
    await queryClient.invalidateQueries(queries, { cancelRefetch: false });
    if (wasReading) await queryClient.invalidateQueries(queries, { cancelRefetch: false });
    // Invalidating succeeds also when the read fails. A refusal is an answer: asking again is no use.
    const failed = queryClient
      .getQueryCache()
      .findAll({ ...queries, type: "active" })
      .find(({ state }) => state.status === "error" && !isRefused(state.error));
    if (failed) throw failed.state.error;
  };
  useListChanges({
    list: "projects",
    enabled: !isVendor,
    onChange: (liveSince) =>
      Promise.all([
        readAgain(["translation-projects", organizationSlug], liveSince),
        readAgain(["translation-project", organizationSlug], liveSince),
        readAgain(["guideline-assignment-projects", organizationSlug], liveSince),
      ]),
  });
  const hasNativeProject =
    !isVendor && projectId !== undefined && parseProviderProjectId(projectId) === null;
  useListChanges({
    list: "files",
    projectId,
    enabled: hasNativeProject,
    onChange: (liveSince) =>
      Promise.all(
        FILE_QUERIES.map((root) => readAgain([root, organizationSlug, projectId], liveSince)),
      ),
  });
  useListChanges({
    list: "progress",
    projectId,
    enabled: hasNativeProject,
    onChange: (liveSince) =>
      Promise.all(
        PROGRESS_QUERIES.map((root) => readAgain([root, organizationSlug, projectId], liveSince)),
      ),
  });
  useListChanges({
    list: isVendor ? "person-tasks" : "tasks",
    onChange: (liveSince) =>
      Promise.all(TASK_QUERIES.map((root) => readAgain([root, organizationSlug], liveSince))),
  });
  useListChanges({
    list: "guidelines",
    enabled: !isVendor,
    // A project of another system has its guidelines here all the same.
    onChange: (liveSince) =>
      Promise.all(
        GUIDELINE_QUERIES.map((root) => readAgain([root, organizationSlug], liveSince, () => true)),
      ),
  });

  return null;
}
