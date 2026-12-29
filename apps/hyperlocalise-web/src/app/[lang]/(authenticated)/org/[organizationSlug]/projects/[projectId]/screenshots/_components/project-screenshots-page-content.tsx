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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useIntl } from "react-intl";
import type { ProjectScreenshot } from "@/packages/screenshots/describing-screenshots/screenshot";
import { announce } from "@ui-sdk/core";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";
import type { BulkResult } from "@/lib/primitives/run-bulk/run-bulk";
import { toast } from "sonner";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { bulkSelectionResult, useSelectionResult } from "@/components/ui/selection-result";
import {
  ContextCoverageCard,
  contextCoverageQueryKey,
} from "@/components/visual-context/context-coverage-card";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { uploadVisualContextScreenshotFile } from "@/lib/translation/upload-native-visual-context";
import {
  createUploadRows,
  runProjectScreenshotUploads,
} from "@/lib/visual-context/project-screenshot-uploads";
import {
  screenshotUploadProgress,
  type ProjectScreenshotUploadRow,
} from "@/packages/screenshots/describing-screenshots/screenshot";
import { useFollowUpload } from "@/components/app-shell/uploads/followed-uploads";
import {
  PROJECT_SCREENSHOT_PAGE_SIZE,
  PROJECT_SCREENSHOT_ZIP_MAX,
  type ProjectScreenshotListQuery,
} from "@/lib/visual-context/project-screenshots.types";
import type { ProjectScreenshotMatchStatus } from "@/packages/screenshots/describing-screenshots/screenshot";

import { useProjectPageQuery } from "../../_components/project-page-shell";
import { ProjectFilesBranchFilter } from "../../files/_components/project-files-branch-filter";
import { ProjectCapturesSection } from "./project-captures-section";
import { ProjectScreenshotEditMode } from "./project-screenshot-edit-mode";
import {
  matchScopeBody,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "@/packages/screenshots/matching-strings/match-strings-dialog";
import { screenshotsPageMessages as messages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";
import {
  DEFAULT_PROJECT_SCREENSHOTS_QUERY,
  ScreenshotsPage,
  type ProjectScreenshotMatchOutcome,
  type ProjectScreenshotsQueryState,
} from "@/packages/screenshots/managing-screenshots/screenshots-page";
import { useProjectScreenshotsSavedViews } from "./use-project-screenshots-saved-views";

const SEARCH_DEBOUNCE_MS = 300;
const MATCH_POLL_MS = 3000;
const BULK_CONCURRENCY = 4;
const FILE_LIST_LIMIT = 500;
const KEY_SEARCH_LIMIT = 50;
const SCREENSHOT_PARAM = "screenshot";

export const projectScreenshotsQueryKey = (organizationSlug: string, projectId: string) =>
  ["project-screenshots", organizationSlug, projectId] as const;

const screenshotId = (screenshot: ProjectScreenshot) => screenshot.id;

type TrackedMatch = { processId: string; name: string };

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ProjectScreenshotsPageContent({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const intl = useIntl();
  const downloadFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const isProviderProject = Boolean(parseProviderProjectId(projectId));
  const projectQuery = useProjectPageQuery(organizationSlug, projectId, {
    enabled: !isProviderProject,
  });

  const [query, setQuery] = useState<ProjectScreenshotsQueryState>(
    DEFAULT_PROJECT_SCREENSHOTS_QUERY,
  );
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [uploads, setUploads] = useState<ProjectScreenshotUploadRow[]>([]);
  const [matchAfterUpload, setMatchAfterUpload] = useState(false);
  const [matchAfterUploadScope, setMatchAfterUploadScope] = useState<ProjectScreenshotMatchScope>({
    kind: "project",
  });
  const [tracked, setTracked] = useState<Record<string, TrackedMatch>>({});
  const followUpload = useFollowUpload();
  const bulkRun = useBulkRun<"match" | "delete">();
  const bulkResult = useSelectionResult();
  /** What the last match of each screenshot found, on its card until it is matched again. */
  const [matchOutcomes, setMatchOutcomes] = useState<Record<string, ProjectScreenshotMatchOutcome>>(
    {},
  );
  const [downloadingCount, setDownloadingCount] = useState(0);
  const [isRenaming, setIsRenaming] = useState(false);

  // Edit mode lives in ?screenshot= so the editor's "Edit tags" link can open it.
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const editingId = searchParams.get(SCREENSHOT_PARAM);
  // The version branch lives in ?branch= as on the Files page. A branch lists its own
  // screenshots first, then main's, and uploads land on it.
  const branch = searchParams.get("branch") || DEFAULT_PROJECT_BRANCH_NAME;
  const setBranch = useCallback(
    (next: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next && next !== DEFAULT_PROJECT_BRANCH_NAME) params.set("branch", next);
      else params.delete("branch");
      params.delete(SCREENSHOT_PARAM);
      const nextQuery = params.toString();
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
      // The file filter names a file on the old branch, which the new one may not have.
      setQuery((current) => ({ ...current, sourcePath: null }));
      setSelectedIds(new Set());
    },
    [router, pathname, searchParams],
  );
  const setEditingId = useCallback(
    (screenshotId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (screenshotId) params.set(SCREENSHOT_PARAM, screenshotId);
      else params.delete(SCREENSHOT_PARAM);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(query.search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query.search]);

  const listQuery: ProjectScreenshotListQuery = {
    sort: query.sort,
    limit: PROJECT_SCREENSHOT_PAGE_SIZE,
    ...(debouncedSearch ? { q: debouncedSearch } : {}),
    ...(query.filter !== "all" ? { filter: query.filter } : {}),
    ...(query.source !== "all" ? { source: query.source } : {}),
    ...(query.sourcePath ? { sourcePath: query.sourcePath } : {}),
    ...(branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {}),
  };

  const screenshotsQuery = useInfiniteQuery({
    queryKey: [...projectScreenshotsQueryKey(organizationSlug, projectId), listQuery],
    enabled: !isProviderProject,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      client.cat.listProjectScreenshots(
        organizationSlug,
        projectId,
        { ...listQuery, offset: pageParam },
        { signal },
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.screenshots.length, 0);
      return lastPage.screenshots.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });

  const filesQuery = useQuery({
    queryKey: ["project-screenshots-files", organizationSlug, projectId, branch],
    enabled: !isProviderProject,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const body = await client.project.files(
        organizationSlug,
        projectId,
        { limit: FILE_LIST_LIMIT, origin: "repository", branch },
        { signal },
      );
      return [...new Set(body.files.map((file) => file.sourcePath))].sort();
    },
  });

  const screenshotPages = screenshotsQuery.data?.pages;
  // A screenshot can move between two steps, and then comes twice.
  const screenshots = useMemo(
    () => [
      ...new Map(
        screenshotPages
          ?.flatMap((page) => page.screenshots)
          .map((screenshot) => [screenshot.id, screenshot]),
      ).values(),
    ],
    [screenshotPages],
  );
  const cards = useRemovedRow(screenshots, screenshotId, branch);
  const canManage = screenshotPages?.[0]?.canManage ?? false;

  // Bindings change with the list (matching, deleting, edit mode), and coverage with them.
  const invalidateList = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: projectScreenshotsQueryKey(organizationSlug, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: contextCoverageQueryKey(organizationSlug, projectId),
        }),
      ]),
    [queryClient, organizationSlug, projectId],
  );

  // Poll the match runs this page started, plus any the list shows as running.
  const pollTargets = useMemo(() => {
    const targets = new Map<string, string>();
    for (const screenshot of screenshots) {
      if (screenshot.activeMatchProcess) {
        targets.set(screenshot.id, screenshot.activeMatchProcess.id);
      }
    }
    for (const [screenshotId, match] of Object.entries(tracked)) {
      targets.set(screenshotId, match.processId);
    }
    return [...targets.entries()];
  }, [screenshots, tracked]);

  const processQueries = useQueries({
    queries: pollTargets.map(([, processId]) => ({
      queryKey: ["project-screenshot-match", organizationSlug, projectId, processId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        client.cat.visualContextMatchProcess(organizationSlug, projectId, processId, { signal }),
      refetchInterval: (state: { state: { data?: { process: { status: string } } } }) => {
        const status = state.state.data?.process.status;
        return status === "completed" || status === "failed" ? false : MATCH_POLL_MS;
      },
    })),
  });

  const matchStatusById: Record<string, ProjectScreenshotMatchStatus> = {};
  pollTargets.forEach(([screenshotId], index) => {
    const status = processQueries[index]?.data?.process.status;
    if (status === "queued" || status === "in_progress") {
      matchStatusById[screenshotId] = status;
    } else if (!status && tracked[screenshotId]) {
      matchStatusById[screenshotId] = "queued";
    }
  });

  const finishedKey = pollTargets
    .map(([screenshotId], index) => {
      const process = processQueries[index]?.data?.process;
      return process && (process.status === "completed" || process.status === "failed")
        ? `${screenshotId}:${process.id}`
        : null;
    })
    .filter(Boolean)
    .join(",");
  const handledFinished = useRef(new Set<string>());

  useEffect(() => {
    if (!finishedKey) return;
    let changed = false;
    pollTargets.forEach(([screenshotId], index) => {
      const process = processQueries[index]?.data?.process;
      if (!process || (process.status !== "completed" && process.status !== "failed")) return;
      if (handledFinished.current.has(process.id)) return;
      handledFinished.current.add(process.id);
      changed = true;
      const match = tracked[screenshotId];
      if (match) {
        const outcome: ProjectScreenshotMatchOutcome =
          process.status === "completed"
            ? { status: "matched", count: process.boundStringsCount ?? 0 }
            : { status: "failed" };
        setMatchOutcomes((current) => ({ ...current, [screenshotId]: outcome }));
        const text =
          outcome.status === "matched"
            ? intl.formatMessage(messages.matchFinished, { count: outcome.count, name: match.name })
            : intl.formatMessage(messages.matchFailed, { name: match.name });
        if (screenshots.some((screenshot) => screenshot.id === screenshotId)) {
          announce(text);
        } else if (outcome.status === "matched") {
          // oxlint-disable-next-line hyperlocalise/no-success-toast -- Its card is on another page or under another filter.
          toast.success(text);
        } else {
          toast.error(text);
        }
      }
    });
    if (changed) {
      setTracked((current) => {
        const next = { ...current };
        for (const id of Object.keys(next)) {
          if (handledFinished.current.has(next[id]?.processId ?? "")) delete next[id];
        }
        return next;
      });
      void invalidateList();
    }
    // finishedKey changes exactly when a polled run finishes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishedKey]);

  const onQueryChange = (next: Partial<ProjectScreenshotsQueryState>) => {
    setQuery((current) => ({ ...current, ...next }));
    setSelectedIds(new Set());
  };
  const savedViews = useProjectScreenshotsSavedViews({
    organizationSlug,
    projectId,
    state: query,
    onOpen: (view) => {
      onQueryChange(view);
      // Its search is whole, so there is no typing to wait for.
      setDebouncedSearch(view.search);
    },
  });

  const targetLocale = projectQuery.data?.targetLocales[0];
  const onSearchKeys = useCallback(
    async (search: string, signal: AbortSignal): Promise<ProjectScreenshotKeyOption[]> => {
      if (!targetLocale) return [];
      const body = await client.cat.queue(
        organizationSlug,
        projectId,
        {
          sourcePath: "*",
          targetLocale,
          branch,
          limit: KEY_SEARCH_LIMIT,
          ...(search ? { search } : {}),
        },
        { signal },
      );
      return body.contentEditorQueue.segments.map((segment) => ({
        id: segment.externalStringId,
        key: segment.key,
        sourceText: segment.sourceText,
      }));
    },
    [client, organizationSlug, projectId, targetLocale, branch],
  );

  const nameOf = (screenshotId: string) => {
    const screenshot = screenshots.find((item) => item.id === screenshotId);
    return (
      screenshot?.name?.trim() || screenshot?.filename || intl.formatMessage(messages.untitled)
    );
  };

  const onUploadFiles = (files: File[]) => {
    const rows = createUploadRows(files);
    setUploads((current) => [...current, ...rows]);
    const follower = followUpload(
      {
        page: "screenshots",
        href: `/org/${organizationSlug}/projects/${projectId}/screenshots?${new URLSearchParams({ branch })}`,
        projectName: projectQuery.data?.name,
      },
      // Files that were refused right away are on this page already.
      rows
        .filter((row) => row.status === "queued")
        .map(({ id, name, size }) => ({ key: id, name, size })),
    );
    const match = matchAfterUpload ? matchScopeBody(matchAfterUploadScope) : undefined;
    void runProjectScreenshotUploads({
      rows,
      files,
      onRowChange: (row) => {
        setUploads((current) => current.map((item) => (item.id === row.id ? row : item)));
        follower.update(row.id, screenshotUploadProgress(row), row.message);
      },
      errorMessage: (error) =>
        goSvcErrorMessage(error, intl.formatMessage(messages.uploadGenericError)),
      upload: async (file, onSent) => {
        const result = await uploadVisualContextScreenshotFile({
          client,
          organizationSlug,
          projectId,
          file,
          match,
          branch,
          onSent,
        });
        if (result.process) {
          const processId = result.process.id;
          const name = result.screenshot.name ?? file.name;
          setTracked((current) => ({ ...current, [result.screenshot.id]: { processId, name } }));
        }
        return { screenshotId: result.screenshot.id, processId: result.process?.id };
      },
    }).then(() => {
      follower.end();
      return invalidateList();
    });
  };

  /** Screenshots an action finished with leave the selection; the ones it could not do stay. */
  const deselect = (screenshotIds: readonly string[]) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of screenshotIds) next.delete(id);
      return next;
    });

  const showBulkResult = (
    result: BulkResult<string>,
    texts: Parameters<typeof bulkSelectionResult<string>>[2],
  ) => {
    const shown = bulkSelectionResult(intl, result, texts);
    if (shown) bulkResult.show(shown);
  };

  const onMatch = async (screenshotIds: string[], scope: ProjectScreenshotMatchScope) => {
    const body = matchScopeBody(scope);
    bulkResult.clear();
    const result = await bulkRun.run("match", {
      items: screenshotIds,
      concurrency: BULK_CONCURRENCY,
      run: async ([screenshotId]) => {
        const { process } = await client.cat.matchVisualContextScreenshot(
          organizationSlug,
          projectId,
          screenshotId!,
          body,
        );
        const name = nameOf(screenshotId!);
        setMatchOutcomes(({ [screenshotId!]: _last, ...others }) => others);
        setTracked((current) => ({ ...current, [screenshotId!]: { processId: process.id, name } }));
      },
    });
    deselect(result.succeeded);
    // One card says so itself.
    if (screenshotIds.length === 1 && result.succeeded.length === 1) return;
    showBulkResult(result, {
      success: (count) => intl.formatMessage(messages.matchStarted, { count }),
      partial: (counts) => intl.formatMessage(messages.matchStartPartial, counts),
      failure: (count) => intl.formatMessage(messages.matchStartFailed, { count }),
      stopped: (counts) => intl.formatMessage(messages.matchStartStopped, counts),
      onRetry: (failed) => void onMatch(failed, scope),
    });
  };

  const onDownload = async (screenshotIds: string[]) => {
    downloadFailure.clear();
    const downloadFailed = intl.formatMessage(messages.downloadFailed);
    if (screenshotIds.length > PROJECT_SCREENSHOT_ZIP_MAX) {
      downloadFailure.show(
        downloadFailed,
        intl.formatMessage(messages.downloadTooMany, { max: PROJECT_SCREENSHOT_ZIP_MAX }),
      );
      return;
    }
    setDownloadingCount(screenshotIds.length);
    try {
      const download = await client.cat.downloadVisualContextScreenshots(
        organizationSlug,
        projectId,
        screenshotIds,
      );
      downloadBlob(download.blob, download.filename ?? "screenshots.zip");
    } catch (error) {
      downloadFailure.show(downloadFailed, goSvcErrorMessage(error, downloadFailed));
    } finally {
      setDownloadingCount(0);
    }
  };

  const onRename = async (screenshotId: string, name: string) => {
    setIsRenaming(true);
    try {
      await client.cat.renameVisualContextScreenshot(
        organizationSlug,
        projectId,
        screenshotId,
        name,
      );
      await invalidateList();
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.renameFailed)), {
        cause: error,
      });
    } finally {
      setIsRenaming(false);
    }
  };

  const onDelete = async (screenshotIds: string[]) => {
    bulkResult.clear();
    const result = await bulkRun.run("delete", {
      items: screenshotIds,
      concurrency: BULK_CONCURRENCY,
      run: ([screenshotId]) =>
        client.cat.deleteVisualContextScreenshot(organizationSlug, projectId, screenshotId!),
    });
    deselect(result.succeeded);
    const deleted = screenshots.find((screenshot) => screenshot.id === result.succeeded[0]);
    if (screenshotIds.length === 1 && deleted) {
      cards.remove(deleted, intl.formatMessage(doneMarkMessages.deleted));
      await invalidateList();
      return;
    }
    showBulkResult(result, {
      success: (count) => intl.formatMessage(messages.deleteFinished, { count }),
      partial: (counts) => intl.formatMessage(messages.deletePartial, counts),
      failure: (count) => intl.formatMessage(messages.deleteFailed, { count }),
      stopped: (counts) => intl.formatMessage(messages.deleteStopped, counts),
      onRetry: (failed) => void onDelete(failed),
    });
    await invalidateList();
  };

  return (
    <>
      <ScreenshotsPage
        coverageCard={
          isProviderProject ? null : (
            <ContextCoverageCard
              organizationSlug={organizationSlug}
              projectId={projectId}
              branch={branch}
              compact
            />
          )
        }
        capturesSection={
          isProviderProject ? null : (
            <ProjectCapturesSection
              organizationSlug={organizationSlug}
              projectId={projectId}
              branch={branch}
              sourceLocale={projectQuery.data?.sourceLocale ?? null}
              onSearchKeys={onSearchKeys}
            />
          )
        }
        branch={branch}
        onOpenScreenshot={setEditingId}
        branchPicker={
          isProviderProject ? null : (
            <ProjectFilesBranchFilter
              organizationSlug={organizationSlug}
              projectId={projectId}
              selectedBranch={branch}
              onSelectedBranchChange={setBranch}
              allowAllBranches={false}
            />
          )
        }
        canManage={canManage}
        isProviderProject={isProviderProject}
        isLoading={screenshotsQuery.isPending}
        isError={screenshotsQuery.isError}
        onRetry={() => void screenshotsQuery.refetch()}
        screenshots={cards.rows}
        deletedMarkAt={cards.markAt}
        matchOutcomes={matchOutcomes}
        bulkResult={bulkResult}
        total={screenshotPages?.at(-1)?.total ?? 0}
        pageSize={PROJECT_SCREENSHOT_PAGE_SIZE}
        onShowMore={
          screenshotsQuery.hasNextPage ? () => void screenshotsQuery.fetchNextPage() : undefined
        }
        isLoadingMore={screenshotsQuery.isFetchingNextPage}
        query={query}
        onQueryChange={onQueryChange}
        savedViews={isProviderProject ? undefined : savedViews}
        files={filesQuery.data ?? []}
        matchStatusById={matchStatusById}
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
        uploads={uploads}
        onUploadFiles={onUploadFiles}
        onClearUploads={() =>
          setUploads((current) =>
            current.filter((row) => row.status === "queued" || row.status === "uploading"),
          )
        }
        matchAfterUpload={matchAfterUpload}
        onMatchAfterUploadChange={setMatchAfterUpload}
        matchAfterUploadScope={matchAfterUploadScope}
        onMatchAfterUploadScopeChange={setMatchAfterUploadScope}
        onSearchKeys={onSearchKeys}
        onMatch={onMatch}
        bulkRun={
          bulkRun.action && bulkRun.progress
            ? {
                action: bulkRun.action,
                progress: bulkRun.progress,
                isStopping: bulkRun.isStopping,
                onStop: bulkRun.stop,
              }
            : null
        }
        onDownload={(ids) => void onDownload(ids)}
        downloadingCount={downloadingCount}
        downloadFailure={downloadFailure.notice}
        onRename={onRename}
        isRenaming={isRenaming}
        onDelete={onDelete}
      />
      {isProviderProject ? null : (
        <ProjectScreenshotEditMode
          key={editingId ?? "closed"}
          organizationSlug={organizationSlug}
          projectId={projectId}
          screenshotId={editingId}
          files={filesQuery.data ?? []}
          onSearchKeys={onSearchKeys}
          onClose={() => setEditingId(null)}
          onChanged={() => void invalidateList()}
        />
      )}
    </>
  );
}
