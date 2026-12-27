"use client";
/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import type { ContentEditorProjectSource } from "@/components/content-editor/shared/content-editor-native-project";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { syncContentEditorQueuesAfterChange } from "@/components/content-editor/project-file/queue-sync/content-editor-queue-sync";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { SegmentActivityFilter } from "@/packages/content-editor/viewing-activity/activity-kinds";
import { StringHistory } from "@/packages/content-editor/viewing-activity/string-history";
import { readStringHistory } from "@/packages/content-editor/viewing-activity/string-history-entries";
import { stringHistoryMessages as messages } from "@/packages/content-editor/viewing-activity/string-history.messages";

import { invalidateContentEditorTargets } from "../project-file/live-sync/content-editor-live-registry";
import { fetchContentEditorActivityLogs } from "./content-editor-activity-log-api";
import {
  segmentRevisionsQueryKey,
  segmentRevisionsQueryKeyRoot,
} from "./content-editor-segment-revisions-query-key";

const PAGE_SIZE = 50;

type HistoryScope = {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
};

function errorCode(error: unknown) {
  return error instanceof GoSvcClientError ? error.code : null;
}

/** One string's history in one language, loaded, with Restore and Undo. */
export function ContentEditorStringHistory({
  scope,
  projectSource = "native",
  segmentId,
  sourcePath,
  targetLocale,
  canEdit = true,
  lockedNote,
  filter,
  onFilterChange,
}: {
  scope: HistoryScope;
  projectSource?: ContentEditorProjectSource;
  segmentId: string;
  sourcePath: string;
  targetLocale: string;
  /** False for someone who may only look, who gets no Restore. */
  canEdit?: boolean;
  /** Why this string can't change now. */
  lockedNote?: ReactNode;
  filter: SegmentActivityFilter;
  onFilterChange: (filter: SegmentActivityFilter) => void;
}) {
  const { taskScoped } = useContentEditorTaskScope();
  const intl = useIntl();
  const queryClient = useQueryClient();
  // Only native strings keep versions, and the activity log is closed to someone here through a task.
  const hasVersions = projectSource === "native";
  const hasEvents = !taskScoped;

  const revisions = useInfiniteQuery({
    queryKey: segmentRevisionsQueryKey({
      organizationSlug: scope.organizationSlug,
      projectId: scope.projectId,
      segmentId,
      sourcePath,
      targetLocale,
    }),
    enabled: hasVersions,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      scope.client.cat.segmentRevisions(
        scope.organizationSlug,
        scope.projectId,
        segmentId,
        { sourcePath, targetLocale, limit: PAGE_SIZE, cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const events = useInfiniteQuery({
    queryKey: [
      "content-editor-activity-logs",
      scope.organizationSlug,
      scope.projectId,
      { sourcePath, segmentId, targetLocale },
    ],
    enabled: hasEvents,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      fetchContentEditorActivityLogs({
        goSvcClient: scope.client,
        organizationSlug: scope.organizationSlug,
        projectId: scope.projectId,
        projectSource,
        query: { sourcePath, segmentId, targetLocale, cursor: pageParam, limit: PAGE_SIZE },
        errorMessage: intl.formatMessage(messages.loadError),
        signal,
      }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const revisionPages = revisions.data?.pages;
  const eventPages = events.data?.pages;
  const history = useMemo(() => {
    if ((hasVersions && !revisionPages) || (hasEvents && !eventPages)) return undefined;
    return readStringHistory({
      versions: hasVersions
        ? {
            items: revisionPages?.flatMap((page) => page.revisions) ?? [],
            hasMore: revisions.hasNextPage,
          }
        : null,
      events: hasEvents
        ? {
            items: eventPages?.flatMap((page) => page.activityLogs) ?? [],
            hasMore: events.hasNextPage,
          }
        : null,
    });
  }, [
    hasVersions,
    hasEvents,
    revisionPages,
    eventPages,
    revisions.hasNextPage,
    events.hasNextPage,
  ]);
  const currentId = revisionPages?.[0]?.revisions.find((revision) => revision.isCurrent)?.id;

  const loadOlder = () => {
    if (history?.older.versions) void revisions.fetchNextPage();
    if (history?.older.events) void events.fetchNextPage();
  };

  /**
   * A restore changes this string; an undo can change any string its operation wrote. Open lists
   * update those rows in place instead of reading every loaded page again.
   */
  const refreshEditor = async (changed: { segmentIds?: string[] }) => {
    const project = [scope.organizationSlug, scope.projectId] as const;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: segmentRevisionsQueryKeyRoot(...project) }),
      queryClient.invalidateQueries({ queryKey: ["content-editor-activity-logs", ...project] }),
      syncContentEditorQueuesAfterChange(
        queryClient,
        { organizationSlug: scope.organizationSlug, projectId: scope.projectId },
        changed,
      ),
      invalidateContentEditorTargets(queryClient, scope),
    ]);
  };

  const restoreFailure = useFailureNotice();
  const undoFailure = useFailureNotice();
  const done = useDoneMark();
  const undone = useSelectionResult();
  const showError = (place: FailureNoticeState, title: MessageDescriptor, error: unknown) => {
    const code = errorCode(error);
    const message =
      code === "cat_revision_conflict"
        ? messages.restoreConflict
        : code === "cat_segment_locked"
          ? messages.restoreLocked
          : code === "source_review_pending"
            ? messages.restoreSourceReview
            : code === "cat_operation_too_large"
              ? messages.undoTooLarge
              : null;
    place.show(intl.formatMessage(title), message ? intl.formatMessage(message) : undefined);
  };

  const clearResults = () => {
    undone.clear();
    restoreFailure.clear();
    undoFailure.clear();
  };

  const restore = useMutation({
    onMutate: clearResults,
    mutationFn: (revisionId: string) =>
      scope.client.cat.restoreSegmentRevision(
        scope.organizationSlug,
        scope.projectId,
        segmentId,
        revisionId,
        { sourcePath, targetLocale, expectedCurrentRevisionId: currentId },
      ),
    onError: (error) => showError(restoreFailure, messages.restoreFailed, error),
    onSettled: async (_result, error) => {
      await refreshEditor({ segmentIds: [segmentId] });
      // Once it is in the list, as the current version.
      if (!error) done.show(intl.formatMessage(doneMarkMessages.restored));
    },
  });

  const undo = useMutation({
    onMutate: clearResults,
    mutationFn: (operationId: string) =>
      scope.client.cat.undoOperation(scope.organizationSlug, scope.projectId, operationId),
    onSuccess: (result) => {
      const skipped =
        result.skippedChangedCount + result.skippedLockedCount + result.skippedSourceReviewCount;
      undone.show({
        title: intl.formatMessage(messages.undoDone, { count: result.restoredCount }),
        reasons: skipped > 0 ? [intl.formatMessage(messages.undoSkipped, { count: skipped })] : [],
      });
    },
    onError: (error) => showError(undoFailure, messages.undoFailed, error),
    onSettled: () => refreshEditor({}),
  });

  // A failed page of older rows leaves the rows on screen.
  const failed = (hasVersions && revisions.isLoadingError) || (hasEvents && events.isLoadingError);
  const canRestore = hasVersions && canEdit;

  return (
    <StringHistory
      entries={history?.entries}
      failed={failed}
      onRetry={() => {
        if (hasVersions && revisions.isLoadingError) void revisions.refetch();
        if (hasEvents && events.isLoadingError) void events.refetch();
      }}
      locale={targetLocale}
      filter={filter}
      onFilterChange={onFilterChange}
      lockedNote={canRestore ? lockedNote : undefined}
      busy={restore.isPending || undo.isPending}
      restoringId={restore.isPending ? restore.variables : undefined}
      onRestore={canRestore ? (versionId) => restore.mutate(versionId) : undefined}
      // Undoing a whole operation reaches other strings and files, so a task owner has no Undo.
      onUndoEverywhere={
        canRestore && !taskScoped ? (operationId) => undo.mutate(operationId) : undefined
      }
      noticeOf={(version) =>
        restore.variables === version.id && restoreFailure.notice ? (
          restoreFailure.notice
        ) : version.operationId !== null && undo.variables === version.operationId ? (
          undone.shown ? (
            <SelectionResultNotice result={undone.shown} onDismiss={undone.clear} />
          ) : (
            undoFailure.notice
          )
        ) : null
      }
      currentMark={done.markAt()}
      onLoadOlder={history?.older.versions || history?.older.events ? loadOlder : undefined}
      isLoadingOlder={revisions.isFetchingNextPage || events.isFetchingNextPage}
      olderFailed={revisions.isFetchNextPageError || events.isFetchNextPageError}
    />
  );
}
