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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl, type MessageDescriptor } from "react-intl";

import { invalidateContentEditorTargets } from "../project-file/live-sync/content-editor-live-registry";
import { syncContentEditorQueuesAfterChange } from "@/components/content-editor/project-file/queue-sync/content-editor-queue-sync";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";

import {
  segmentRevisionsQueryKey,
  segmentRevisionsQueryKeyRoot,
} from "./content-editor-segment-revisions-query-key";
import { StringVersions } from "@/packages/content-editor/viewing-activity/string-versions";
import { contentEditorSegmentRevisionsMessages as messages } from "@/packages/content-editor/viewing-activity/string-versions.messages";

const REVISIONS_PAGE_SIZE = 20;

type RevisionsScope = {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
};

function errorCode(error: unknown) {
  return error instanceof GoSvcClientError ? error.code : null;
}

export function SegmentRevisions({
  scope,
  segmentId,
  sourcePath,
  targetLocale,
}: {
  scope: RevisionsScope;
  segmentId: string;
  sourcePath: string;
  targetLocale: string;
}) {
  // Undoing a whole operation reaches other strings and files, so a task owner has no Undo.
  const { taskScoped } = useContentEditorTaskScope();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = segmentRevisionsQueryKey({
    organizationSlug: scope.organizationSlug,
    projectId: scope.projectId,
    segmentId,
    sourcePath,
    targetLocale,
  });
  const revisions = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      scope.client.cat.segmentRevisions(
        scope.organizationSlug,
        scope.projectId,
        segmentId,
        { sourcePath, targetLocale, limit: REVISIONS_PAGE_SIZE, cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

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

  const items = revisions.data?.pages.flatMap((page) => page.revisions);
  const currentId = items?.find((revision) => revision.isCurrent)?.id;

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

  const restoringId = restore.isPending ? restore.variables : undefined;

  return (
    <StringVersions
      versions={items}
      failed={revisions.isError}
      onRetry={() => void revisions.refetch()}
      targetLocale={targetLocale}
      busy={restore.isPending || undo.isPending}
      restoringId={restoringId}
      onRestore={(versionId) => restore.mutate(versionId)}
      onUndo={taskScoped ? undefined : (operationId) => undo.mutate(operationId)}
      noticeOf={(version) =>
        restore.variables === version.id && restoreFailure.notice ? (
          restoreFailure.notice
        ) : undo.variables === version.operationId ? (
          undone.shown ? (
            <SelectionResultNotice result={undone.shown} onDismiss={undone.clear} />
          ) : (
            undoFailure.notice
          )
        ) : null
      }
      currentMark={done.markAt()}
      onLoadMore={revisions.hasNextPage ? () => void revisions.fetchNextPage() : undefined}
      isLoadingMore={revisions.isFetchingNextPage}
    />
  );
}
