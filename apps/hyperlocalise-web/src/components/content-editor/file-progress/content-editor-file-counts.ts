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
import { useCallback, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { serializeAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import {
  fetchProjectFileProgress,
  projectFileProgressQueryKey,
  projectFileProgressQueryKeyRoot,
} from "@/lib/projects/project-file-progress";
import {
  fileCountsFromProgress,
  type FileCountFilter,
  type FileCounts,
} from "@/packages/content-editor/showing-file-progress/file-progress";

import { fetchProjectFileContentEditorQueuePage } from "../project-file/project-file-content-editor-api";

const COUNTS_STALE_TIME_MS = 30_000;
const COUNTS_REFRESH_MS = 60_000;
/** A pause after a save, so that several saves in a row are counted once. */
const RECOUNT_DELAY_MS = 2_000;

export function contentEditorFileCountsQueryKeyRoot(organizationSlug: string, projectId: string) {
  return ["content-editor-file-counts", organizationSlug, projectId] as const;
}

export type ContentEditorFileCountsScope = {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  /** The files that all-files mode is narrowed to, as in the address. */
  sourcePaths: string | null;
  branch: string | null;
  /** The task that the strings are opened for: only its strings count. */
  jobId?: string;
  /** Here through a task, and so refused what is about the whole project. */
  taskScoped: boolean;
  /** Our own projects know which strings have QA issues and queries. */
  isNativeProject: boolean;
  /** Set when our service lists the strings of this project. */
  catGoSvcClient?: GoSvcClient;
};

/** The counts of what the editor has open, whatever its list is filtered by. Null until known. */
export function useContentEditorFileCounts(
  scope: ContentEditorFileCountsScope,
  { enabled }: { enabled: boolean },
): FileCounts | null {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const { catGoSvcClient, isNativeProject, taskScoped, ...queueScope } = scope;
  const { organizationSlug, projectId, sourcePath, targetLocale, sourcePaths, branch, jobId } =
    scope;
  // The project's progress knows neither tasks nor single keys, so the list counts those.
  const countsByList = Boolean(jobId) || taskScoped || scope.resourceType === "key";
  const isReady = enabled && Boolean(targetLocale);
  const refresh = { staleTime: COUNTS_STALE_TIME_MS, refetchInterval: COUNTS_REFRESH_MS };

  const progressQuery = useQuery({
    queryKey: projectFileProgressQueryKey(organizationSlug, projectId, targetLocale, branch),
    queryFn: () =>
      fetchProjectFileProgress(goSvcClient, organizationSlug, projectId, targetLocale, branch),
    enabled: isReady && !countsByList,
    ...refresh,
  });

  const countStrings = async (filter: FileCountFilter, signal: AbortSignal) => {
    const { pagination } = await fetchProjectFileContentEditorQueuePage({
      ...queueScope,
      search: "",
      queueFilter: filter,
      queueSort: "file_order",
      queueAdvanced: jobId ? serializeAdvancedQueueFilter({ jobId }) : undefined,
      limit: 1,
      offset: 0,
      projectSource: isNativeProject ? "native" : undefined,
      goSvcClient: catGoSvcClient,
      intl,
      signal,
    });
    return pagination?.totalCount;
  };
  const countsKey = [
    ...contentEditorFileCountsQueryKeyRoot(organizationSlug, projectId),
    queueScope,
  ] as const;

  const statusQuery = useQuery({
    queryKey: [...countsKey, "status"],
    queryFn: async ({ signal }): Promise<FileCounts | null> => {
      const [untranslated, needsReview, approved] = await Promise.all([
        countStrings("untranslated", signal),
        countStrings("needs_review", signal),
        countStrings("reviewed", signal),
      ]);
      return untranslated == null || needsReview == null || approved == null
        ? null
        : { total: untranslated + needsReview + approved, untranslated, needsReview, approved };
    },
    enabled: isReady && countsByList && isNativeProject,
    ...refresh,
  });
  const openWorkQuery = useQuery({
    queryKey: [...countsKey, "open-work"],
    queryFn: async ({ signal }) => {
      const [qaIssues, openQueries] = await Promise.all([
        countStrings("qa_issues", signal),
        countStrings("has_issues", signal),
      ]);
      return { qaIssues: qaIssues ?? undefined, openQueries: openQueries ?? undefined };
    },
    enabled: isReady && isNativeProject && !taskScoped,
    ...refresh,
  });

  if (!isReady) {
    return null;
  }
  const isAllFiles = isContentEditorAllFilesSourcePath(sourcePath);
  const strings = countsByList
    ? statusQuery.data
    : progressQuery.data &&
      fileCountsFromProgress(progressQuery.data, {
        sourcePaths: isAllFiles
          ? (sourcePaths
              ?.split(",")
              .map((path) => path.trim())
              .filter(Boolean) ?? null)
          : [sourcePath],
        externalResourceId: scope.externalResourceId,
      });
  return strings ? { ...strings, ...openWorkQuery.data } : null;
}

/** Counts again shortly after the last of the calls, for after a save. */
export function useRecountContentEditorFile(organizationSlug: string, projectId: string) {
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      for (const queryKey of [
        projectFileProgressQueryKeyRoot(organizationSlug, projectId),
        contentEditorFileCountsQueryKeyRoot(organizationSlug, projectId),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    }, RECOUNT_DELAY_MS);
  }, [organizationSlug, projectId, queryClient]);
}
