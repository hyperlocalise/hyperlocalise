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
import { useIntl } from "react-intl";

import { PlanHistoryLimit } from "@/components/billing/plan-button";
import type { ContentEditorProjectSource } from "@/components/content-editor/shared/content-editor-native-project";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { activityHiddenAfterDays } from "@/lib/activity-log/activity-history-limit";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { SegmentActivityFilter } from "@/packages/content-editor/viewing-activity/activity-kinds";
import { StringHistory } from "@/packages/content-editor/viewing-activity/string-history";
import { readStringHistory } from "@/packages/content-editor/viewing-activity/string-history-entries";
import { stringHistoryMessages as messages } from "@/packages/content-editor/viewing-activity/string-history.messages";

import { fetchContentEditorActivityLogs } from "./content-editor-activity-log-api";
import { segmentRevisionsQueryKey } from "./content-editor-segment-revisions-query-key";
import { refreshChangedTranslations } from "./refresh-changed-translations";
import { useUndoOperation } from "./use-undo-operation";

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
            olderHidden: activityHiddenAfterDays(revisionPages) !== null,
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
  const hiddenAfter = activityHiddenAfterDays(revisionPages) ?? activityHiddenAfterDays(eventPages);
  const currentId = revisionPages?.[0]?.revisions.find((revision) => revision.isCurrent)?.id;

  const loadOlder = () => {
    if (history?.older.versions) void revisions.fetchNextPage();
    if (history?.older.events) void events.fetchNextPage();
  };

  const restoreFailure = useFailureNotice();
  const done = useDoneMark();
  const undoing = useUndoOperation(scope);
  const showRestoreError = (error: unknown) => {
    const code = errorCode(error);
    const message =
      code === "cat_revision_conflict"
        ? messages.restoreConflict
        : code === "cat_segment_locked"
          ? messages.restoreLocked
          : code === "source_review_pending"
            ? messages.restoreSourceReview
            : code === "cat_translation_approved"
              ? messages.restoreApproved
              : null;
    restoreFailure.show(
      intl.formatMessage(messages.restoreFailed),
      message ? intl.formatMessage(message) : undefined,
    );
  };

  const restore = useMutation({
    onMutate: () => {
      restoreFailure.clear();
      undoing.clear();
    },
    mutationFn: (revisionId: string) =>
      scope.client.cat.restoreSegmentRevision(
        scope.organizationSlug,
        scope.projectId,
        segmentId,
        revisionId,
        { sourcePath, targetLocale, expectedCurrentRevisionId: currentId },
      ),
    onError: showRestoreError,
    onSettled: async (_result, error) => {
      await refreshChangedTranslations(queryClient, scope, { segmentIds: [segmentId] });
      // Once it is in the list, as the current version.
      if (!error) done.show(intl.formatMessage(doneMarkMessages.restored));
    },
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
      busy={restore.isPending || undoing.isPending}
      restoringId={restore.isPending ? restore.variables : undefined}
      onRestore={canRestore ? (versionId) => restore.mutate(versionId) : undefined}
      // Undoing a whole operation reaches other strings and files, so a task owner has no Undo.
      onUndoEverywhere={
        canRestore && !taskScoped
          ? (operationId) => {
              restoreFailure.clear();
              undoing.undo(operationId);
            }
          : undefined
      }
      noticeOf={(version) =>
        restore.variables === version.id && restoreFailure.notice
          ? restoreFailure.notice
          : version.operationId !== null && undoing.operationId === version.operationId
            ? undoing.notice
            : null
      }
      currentMark={done.markAt()}
      onLoadOlder={history?.older.versions || history?.older.events ? loadOlder : undefined}
      olderNotice={
        hiddenAfter === null ? undefined : (
          <PlanHistoryLimit organizationSlug={scope.organizationSlug} days={hiddenAfter} />
        )
      }
      isLoadingOlder={revisions.isFetchingNextPage || events.isFetchingNextPage}
      olderFailed={revisions.isFetchNextPageError || events.isFetchNextPageError}
    />
  );
}
