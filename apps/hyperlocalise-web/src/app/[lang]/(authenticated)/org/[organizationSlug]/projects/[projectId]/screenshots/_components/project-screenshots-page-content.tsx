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
import { useInfiniteQuery, useQueries, useQuery, type InfiniteData } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useIntl } from "react-intl";
import { toast } from "sonner";
import { announce } from "@ui-sdk/core";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { bulkSelectionResult, useSelectionResult } from "@/components/ui/selection-result";
import {
  buildContextCoverageEditorHref,
  contextCoveragePercents,
  contextCoverageQueryKey,
} from "@/components/visual-context/context-coverage-model";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { useOpenRowInAddress } from "@/hooks/use-open-row-in-address";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { BulkResult } from "@/lib/primitives/run-bulk/run-bulk";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type {
  ProjectGalleryListQuery,
  ProjectGalleryListResponse,
} from "@/lib/visual-context/project-gallery.types";
import {
  PROJECT_SCREENSHOT_PAGE_SIZE,
  PROJECT_SCREENSHOT_ZIP_MAX,
} from "@/lib/visual-context/project-screenshots.types";
import {
  DEFAULT_GALLERY_QUERY,
  galleryItemId,
  galleryItemName,
  type GalleryItem,
  type GalleryQuery,
} from "@/packages/screenshots/describing-screenshots/gallery";
import type { ProjectScreenshotMatchStatus } from "@/packages/screenshots/describing-screenshots/screenshot";
import type { ProjectScreenshotMatchOutcome } from "@/packages/screenshots/managing-screenshots/gallery-card";
import { ScreenshotsPage } from "@/packages/screenshots/managing-screenshots/screenshots-page";
import { screenshotsPageMessages as messages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";
import {
  matchScopeBody,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "@/packages/screenshots/matching-strings/match-strings-dialog";

import { useProjectPageQuery } from "../../_components/project-page-shell";
import { ProjectFilesBranchFilter } from "../../files/_components/project-files-branch-filter";
import { ProjectCaptureDialogs, type OpenCaptureDialog } from "./project-capture-dialogs";
import { ProjectGalleryPanel } from "./project-gallery-panel";
import { projectScreenshotsQueryKey, useInvalidateGallery } from "./project-gallery-query-keys";
import { ProjectScreenshotEditMode } from "./project-screenshot-edit-mode";
import { useGalleryUploads } from "./use-gallery-uploads";
import { useProjectScreenshotsSavedViews } from "./use-project-screenshots-saved-views";

const SEARCH_DEBOUNCE_MS = 300;
const MATCH_POLL_MS = 3000;
const BULK_CONCURRENCY = 4;
const FILE_LIST_LIMIT = 500;
const KEY_SEARCH_LIMIT = 50;
const SCREENSHOT_PARAM = "screenshot";
const ITEM_PARAM = "item";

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
  const { client } = useGoSvcClient();
  const isProviderProject = Boolean(parseProviderProjectId(projectId));
  const projectQuery = useProjectPageQuery(organizationSlug, projectId, {
    enabled: !isProviderProject,
  });

  const [query, setQuery] = useState<GalleryQuery>(DEFAULT_GALLERY_QUERY);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [matchAfterUpload, setMatchAfterUpload] = useState(false);
  const [matchAfterUploadScope, setMatchAfterUploadScope] = useState<ProjectScreenshotMatchScope>({
    kind: "project",
  });
  const [tracked, setTracked] = useState<Record<string, TrackedMatch>>({});
  const bulkRun = useBulkRun<"match" | "delete">();
  const bulkResult = useSelectionResult();
  /** What the last match of each screenshot found, on its card until it is matched again. */
  const [matchOutcomes, setMatchOutcomes] = useState<Record<string, ProjectScreenshotMatchOutcome>>(
    {},
  );
  const [downloadingCount, setDownloadingCount] = useState(0);
  const [isRenaming, setIsRenaming] = useState(false);
  const [captureDialog, setCaptureDialog] = useState<OpenCaptureDialog>(null);

  // Edit mode lives in ?screenshot= so the editor's "Edit tags" link can open it.
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [openId, setOpenId] = useOpenRowInAddress(ITEM_PARAM);
  const editingId = searchParams.get(SCREENSHOT_PARAM);
  // The version branch lives in ?branch= as on the Files page. A branch lists its own
  // items first, then main's, and uploads land on it.
  const branch = searchParams.get("branch") || DEFAULT_PROJECT_BRANCH_NAME;
  const setBranch = useCallback(
    (next: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next && next !== DEFAULT_PROJECT_BRANCH_NAME) params.set("branch", next);
      else params.delete("branch");
      params.delete(SCREENSHOT_PARAM);
      params.delete(ITEM_PARAM);
      setCaptureDialog(null);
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

  const listQuery: ProjectGalleryListQuery = {
    sort: query.sort,
    limit: PROJECT_SCREENSHOT_PAGE_SIZE,
    ...(query.kind !== "all" ? { kind: query.kind } : {}),
    ...(debouncedSearch ? { q: debouncedSearch } : {}),
    ...(query.filter !== "all" ? { filter: query.filter } : {}),
    ...(query.source !== "all" ? { source: query.source } : {}),
    ...(query.sourcePath ? { sourcePath: query.sourcePath } : {}),
    ...(branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {}),
  };

  const galleryQuery = useInfiniteQuery({
    queryKey: [...projectScreenshotsQueryKey(organizationSlug, projectId), listQuery],
    enabled: !isProviderProject,
    // Keep the old list while a search loads, but never another branch's: its cards would act on
    // items of that branch.
    placeholderData: (
      previous: InfiniteData<ProjectGalleryListResponse, number> | undefined,
      previousQuery,
    ) =>
      (previousQuery?.queryKey[3] as ProjectGalleryListQuery | undefined)?.branch ===
      listQuery.branch
        ? previous
        : undefined,
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }): Promise<ProjectGalleryListResponse> =>
      client.cat.listVisualContextGallery(
        organizationSlug,
        projectId,
        { ...listQuery, offset: pageParam },
        { signal },
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0);
      return lastPage.items.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });
  const coverageQuery = useQuery({
    queryKey: [...contextCoverageQueryKey(organizationSlug, projectId), branch],
    enabled: !isProviderProject,
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      client.cat.visualContextCoverage(organizationSlug, projectId, { branch }, { signal }),
  });
  const coverage = coverageQuery.data?.coverage;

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

  const pages = galleryQuery.data?.pages;
  // An item can move between two steps, and then comes twice.
  const items = useMemo(
    () => [
      ...new Map(
        pages?.flatMap((page) => page.items).map((item) => [galleryItemId(item), item]),
      ).values(),
    ],
    [pages],
  );
  const cards = useRemovedRow(items, galleryItemId, branch);
  const canManage = pages?.[0]?.canManage ?? false;
  const invalidateGallery = useInvalidateGallery(organizationSlug, projectId);
  const { uploads, onUploadFiles, onClearUploads } = useGalleryUploads({
    organizationSlug,
    projectId,
    projectName: projectQuery.data?.name,
    sourceLocale: projectQuery.data?.sourceLocale ?? null,
    branch,
    onMatchStarted: (screenshotId, match) =>
      setTracked((current) => ({ ...current, [screenshotId]: match })),
  });

  // Poll the match runs this page started, plus any the list shows as running.
  const pollTargets = useMemo(() => {
    const targets = new Map<string, string>();
    for (const item of items) {
      if (item.type === "screenshot" && item.screenshot.activeMatchProcess) {
        targets.set(item.screenshot.id, item.screenshot.activeMatchProcess.id);
      }
    }
    for (const [screenshotId, match] of Object.entries(tracked)) {
      targets.set(screenshotId, match.processId);
    }
    return [...targets.entries()];
  }, [items, tracked]);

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
        if (items.some((item) => galleryItemId(item) === screenshotId)) {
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
      void invalidateGallery();
    }
    // finishedKey changes exactly when a polled run finishes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishedKey]);

  const onQueryChange = (next: Partial<GalleryQuery>) => {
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

  const nameOf = (id: string) => {
    const item = items.find((other) => galleryItemId(other) === id);
    return (item && galleryItemName(item)) || intl.formatMessage(messages.untitled);
  };

  /** Items an action finished with leave the selection; the ones it could not do stay. */
  const deselect = (ids: readonly string[]) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of ids) next.delete(id);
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
      await invalidateGallery();
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.renameFailed)), {
        cause: error,
      });
    } finally {
      setIsRenaming(false);
    }
  };

  /** A screen goes with every size, theme and language that belongs to this branch. */
  const deleteItem = async (item: GalleryItem) => {
    if (item.type === "screenshot") {
      await client.cat.deleteVisualContextScreenshot(
        organizationSlug,
        projectId,
        item.screenshot.id,
      );
      return;
    }
    const { screenId, sourceInstance } = item.capture.cover;
    const { captures } = await client.cat.listVisualContextCaptures(organizationSlug, projectId, {
      screenId,
      ...(branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {}),
    });
    for (const capture of captures) {
      if (capture.sourceInstance !== sourceInstance || capture.inherited) continue;
      await client.cat.deleteVisualContextCapture(organizationSlug, projectId, capture.id);
    }
  };

  const onDelete = async (targets: GalleryItem[]) => {
    bulkResult.clear();
    const byId = new Map(targets.map((item) => [galleryItemId(item), item]));
    const result = await bulkRun.run("delete", {
      items: [...byId.keys()],
      concurrency: BULK_CONCURRENCY,
      run: ([id]) => deleteItem(byId.get(id!)!),
    });
    deselect(result.succeeded);
    if (openId && result.succeeded.includes(openId)) setOpenId(null);
    const deleted = byId.get(result.succeeded[0] ?? "");
    if (targets.length === 1 && deleted) {
      cards.remove(deleted, intl.formatMessage(doneMarkMessages.deleted));
      await invalidateGallery();
      return;
    }
    showBulkResult(result, {
      success: (count) => intl.formatMessage(messages.deleteFinished, { count }),
      partial: (counts) => intl.formatMessage(messages.deletePartial, counts),
      failure: (count) => intl.formatMessage(messages.deleteFailed, { count }),
      stopped: (counts) => intl.formatMessage(messages.deleteStopped, counts),
      onRetry: (failed) => void onDelete(failed.flatMap((id) => byId.get(id) ?? [])),
    });
    await invalidateGallery();
  };

  const mostUncoveredFile =
    coverage?.files
      .filter((file) => file.sourcePath && file.uncoveredStrings > 0)
      .toSorted((a, b) => b.uncoveredStrings - a.uncoveredStrings)[0]?.sourcePath ?? null;

  return (
    <>
      <ScreenshotsPage
        branch={branch}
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
        isLoading={galleryQuery.isPending}
        isError={galleryQuery.isLoadingError}
        onRetry={() => void galleryQuery.refetch()}
        items={cards.rows}
        total={pages?.at(-1)?.total ?? 0}
        libraryTotal={pages?.at(-1)?.libraryTotal ?? 0}
        counts={pages?.at(-1)?.counts ?? null}
        attention={pages?.at(-1)?.attention ?? null}
        coverage={
          coverage && coverage.totalStrings > 0
            ? {
                totalStrings: coverage.totalStrings,
                coveredStrings: coverage.coveredStrings,
                uncoveredStrings: coverage.uncoveredStrings,
                percents: contextCoveragePercents(coverage),
                mostUncoveredFile,
              }
            : null
        }
        isCoverageLoading={coverageQuery.isPending}
        editorLink={
          <OrgNavLink
            href={buildContextCoverageEditorHref({
              organizationSlug,
              projectId,
              branch,
              state: "without",
              sourcePath: mostUncoveredFile,
            })}
          />
        }
        openId={openId}
        onOpenItem={setOpenId}
        onTagStrings={setEditingId}
        renderPanel={(item, open) => (
          <ProjectGalleryPanel
            key={galleryItemId(item)}
            organizationSlug={organizationSlug}
            projectId={projectId}
            branch={branch}
            item={item}
            open={open}
            canManage={canManage}
            onOpenScreenshot={setEditingId}
            onOpenDialog={setCaptureDialog}
            onReplace={(replace, file) => onUploadFiles([file], { replace })}
          />
        )}
        deletedMarkAt={cards.markAt}
        matchOutcomes={matchOutcomes}
        bulkResult={bulkResult}
        pageSize={PROJECT_SCREENSHOT_PAGE_SIZE}
        onShowMore={galleryQuery.hasNextPage ? () => void galleryQuery.fetchNextPage() : undefined}
        isLoadingMore={galleryQuery.isFetchingNextPage}
        moreFailure={
          galleryQuery.isFetchNextPageError ? (
            <FailureNotice
              title={intl.formatMessage(messages.moreFailed)}
              reason={goSvcErrorMessage(galleryQuery.error, "")}
            />
          ) : null
        }
        query={query}
        onQueryChange={onQueryChange}
        savedViews={isProviderProject ? undefined : savedViews}
        files={filesQuery.data ?? []}
        matchStatusById={matchStatusById}
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
        uploads={uploads}
        onUploadFiles={(files) =>
          onUploadFiles(files, matchAfterUpload ? { matchScope: matchAfterUploadScope } : {})
        }
        onClearUploads={onClearUploads}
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
        <>
          <ProjectCaptureDialogs
            organizationSlug={organizationSlug}
            projectId={projectId}
            branch={branch}
            open={captureDialog}
            onClose={() => setCaptureDialog(null)}
            onSearchKeys={onSearchKeys}
          />
          <ProjectScreenshotEditMode
            key={editingId ?? "closed"}
            organizationSlug={organizationSlug}
            projectId={projectId}
            screenshotId={editingId}
            files={filesQuery.data ?? []}
            onSearchKeys={onSearchKeys}
            onClose={() => setEditingId(null)}
            onChanged={() => void invalidateGallery()}
          />
        </>
      )}
    </>
  );
}
