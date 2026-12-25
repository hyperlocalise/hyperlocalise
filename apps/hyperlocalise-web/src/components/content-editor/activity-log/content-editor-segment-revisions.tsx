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
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { invalidateContentEditorTargets } from "../project-file/live-sync/content-editor-live-registry";
import { syncContentEditorQueuesAfterChange } from "@/components/content-editor/project-file/queue-sync/content-editor-queue-sync";
import { multilingualMessages } from "@/components/content-editor/multilingual/content-editor-multilingual.messages";
import { TRANSLATION_ORIGIN_WRITERS } from "@/packages/strings/describing-strings/translation-origin-writer";
import { JobsIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type {
  CatRevisionActorKind,
  CatSegmentRevision,
} from "@/lib/go-svc/go-svc-cat-revisions.types";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WrittenBy } from "@/components/ui/written-by";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";

import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";
import {
  segmentRevisionsQueryKey,
  segmentRevisionsQueryKeyRoot,
} from "./content-editor-segment-revisions-query-key";
import { contentEditorSegmentRevisionsMessages as messages } from "./content-editor-segment-revisions.messages";
import { ArrowCounterClockwiseIcon, KeyIcon } from "@phosphor-icons/react";

const REVISIONS_PAGE_SIZE = 20;
const UNDO_OPERATION_PREFIX = "undo:";

type RevisionsScope = {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
};

/** Who saved a version or made a change. Who wrote the text is another question: see `WrittenBy`. */
export function RevisionActor({
  actor,
  provenance,
}: {
  actor: { kind: CatRevisionActorKind; displayName: string; userId?: string | null };
  provenance?: CatSegmentRevision["provenance"];
}) {
  const visual = () => {
    switch (actor.kind) {
      case "user":
        return <PersonAvatar userId={actor.userId} name={actor.displayName} size="xs" />;
      case "agent":
        return <AgentAvatar size="xs" />;
      case "api_key":
        return <KeyIcon className="size-4 shrink-0" aria-hidden />;
      case "system":
        return <JobsIcon className="size-4 shrink-0" aria-hidden />;
    }
  };
  return (
    <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
      {visual()}
      <Text tagName="span" weight="medium" size="inherit">
        {actor.kind === "api_key" ? (
          <FormattedMessage {...messages.byApiKey} values={{ name: actor.displayName }} />
        ) : actor.kind === "system" && provenance === "translation_job" ? (
          <FormattedMessage {...messages.byJob} />
        ) : (
          actor.displayName
        )}
      </Text>
    </Row>
  );
}

const VERSION_STATUSES: Record<string, { kind: StatusKind; label: MessageDescriptor }> = {
  draft: { kind: "queued", label: multilingualMessages.statusDraft },
  needs_review: { kind: "waiting", label: multilingualMessages.statusNeedsReview },
  approved: { kind: "done", label: multilingualMessages.approved },
  rejected: { kind: "failed", label: multilingualMessages.statusRejected },
};

/** The review status a version was saved with. */
export function VersionStatus({ status }: { status: string }) {
  const known = VERSION_STATUSES[status];
  return known ? (
    <StatusBadge status={known.kind}>
      <FormattedMessage {...known.label} />
    </StatusBadge>
  ) : null;
}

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
  const [pendingUndo, setPendingUndo] = useState<string | null>(null);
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

  const items = revisions.data?.pages.flatMap((page) => page.revisions) ?? [];
  const currentId = items.find((revision) => revision.isCurrent)?.id;

  const clearFailures = () => {
    restoreFailure.clear();
    undoFailure.clear();
  };

  const restore = useMutation({
    onMutate: clearFailures,
    mutationFn: (revisionId: string) =>
      scope.client.cat.restoreSegmentRevision(
        scope.organizationSlug,
        scope.projectId,
        segmentId,
        revisionId,
        { sourcePath, targetLocale, expectedCurrentRevisionId: currentId },
      ),
    onSuccess: () => toast.success(intl.formatMessage(messages.restored)),
    onError: (error) => showError(restoreFailure, messages.restoreFailed, error),
    onSettled: () => refreshEditor({ segmentIds: [segmentId] }),
  });

  const undo = useMutation({
    onMutate: clearFailures,
    mutationFn: (operationId: string) =>
      scope.client.cat.undoOperation(scope.organizationSlug, scope.projectId, operationId),
    onSuccess: (result) => {
      const skipped =
        result.skippedChangedCount + result.skippedLockedCount + result.skippedSourceReviewCount;
      toast.success(intl.formatMessage(messages.undoDone, { count: result.restoredCount }), {
        description:
          skipped > 0 ? intl.formatMessage(messages.undoSkipped, { count: skipped }) : undefined,
      });
    },
    onError: (error) => showError(undoFailure, messages.undoFailed, error),
    onSettled: () => refreshEditor({}),
  });

  const busy = restore.isPending || undo.isPending;

  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      border="bottom"
      paddingBottom="2u"
    >
      <Title tagName="h3" typographyRole="group-title">
        <FormattedMessage {...messages.title} />
      </Title>
      {revisions.isPending ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...messages.loading} />
        </Text>
      ) : revisions.isError ? (
        <Row role="alert" spacing="1u" alignY="center" textSize="xsmall">
          <FormattedMessage {...messages.loadError} />
          <Button size="sm" variant="outline" onClick={() => void revisions.refetch()}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </Row>
      ) : items.length === 0 ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.empty} />
        </Text>
      ) : (
        <List ordered spacing="1.5u">
          {items.map((revision, index) => {
            const previous = items[index + 1];
            return (
              <Box
                tagName="li"
                key={revision.id}
                borderRadius="standard"
                border="standard"
                padding="1.5u"
              >
                <Row
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  textSize="xsmall"
                >
                  {/* The agent's own text needs one unicorn, not two. */}
                  {revision.actor.kind === "agent" && revision.origin === "machine" ? null : (
                    <RevisionActor actor={revision.actor} provenance={revision.provenance} />
                  )}
                  <Tooltip>
                    <TooltipTrigger render={<Text tagName="span" size="inherit" />}>
                      <WrittenBy writer={TRANSLATION_ORIGIN_WRITERS[revision.origin]} />
                    </TooltipTrigger>
                    <TooltipContent>{intl.formatMessage(messages.originHint)}</TooltipContent>
                  </Tooltip>
                  <VersionStatus status={revision.status} />
                  {revision.isCurrent ? (
                    <Badge variant="secondary">
                      <FormattedMessage {...messages.current} />
                    </Badge>
                  ) : null}
                  <Text tagName="span" tone="subtle" size="inherit">
                    {formatTimestamp(revision.createdAt, intl)}
                  </Text>
                </Row>
                {revision.restoredFromRevisionId ? (
                  <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
                    <FormattedMessage {...messages.restoredLabel} />
                  </Box>
                ) : revision.operationId?.startsWith(UNDO_OPERATION_PREFIX) ? (
                  <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
                    <FormattedMessage {...messages.undoneLabel} />
                  </Box>
                ) : null}
                <RevisionText
                  text={revision.text}
                  previousText={previous?.text}
                  locale={targetLocale}
                />
                <Box display="flex" flexWrap="wrap" spacing="1u" paddingTop="1u">
                  {!revision.isCurrent ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => restore.mutate(revision.id)}
                    >
                      {restore.isPending && restore.variables === revision.id ? (
                        <FormattedMessage {...messages.restoring} />
                      ) : (
                        <FormattedMessage {...messages.restore} />
                      )}
                    </Button>
                  ) : null}
                  {revision.operationId && !taskScoped ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setPendingUndo(revision.operationId)}
                    >
                      <FormattedMessage {...messages.undo} />
                    </Button>
                  ) : null}
                </Box>
                {restore.variables === revision.id && restoreFailure.notice ? (
                  <Box paddingTop="1u">{restoreFailure.notice}</Box>
                ) : null}
                {undo.variables === revision.operationId && undoFailure.notice ? (
                  <Box paddingTop="1u">{undoFailure.notice}</Box>
                ) : null}
              </Box>
            );
          })}
        </List>
      )}
      {revisions.hasNextPage ? (
        <Button
          size="sm"
          variant="outline"
          disabled={revisions.isFetchingNextPage}
          onClick={() => void revisions.fetchNextPage()}
        >
          <FormattedMessage {...messages.loadMore} />
        </Button>
      ) : null}
      <ConfirmDialog
        open={pendingUndo !== null}
        onOpenChange={(open) => {
          if (!open) setPendingUndo(null);
        }}
        title={<FormattedMessage {...messages.undoTitle} />}
        description={<FormattedMessage {...messages.undoDescription} />}
        cancelLabel={<FormattedMessage {...messages.undoCancel} />}
        confirmLabel={<FormattedMessage {...messages.undoConfirm} />}
        icon={ArrowCounterClockwiseIcon}
        onConfirm={() => {
          if (pendingUndo) undo.mutate(pendingUndo);
          setPendingUndo(null);
        }}
      />
    </Box>
  );
}

/** A version's text, marked against the version before it when that one is loaded. */
function RevisionText({
  text,
  previousText,
  locale,
}: {
  text: string;
  previousText?: string;
  locale: string;
}) {
  if (!text) {
    return (
      <Box paddingTop="1u">
        <Text size="small" fontStyle="italic" tone="subtle">
          <FormattedMessage {...messages.emptyText} />
        </Text>
      </Box>
    );
  }
  if (previousText === undefined) {
    return (
      <Box paddingTop="1u">
        <Text size="small" breakBehavior="word" preserveWhitespace>
          {text}
        </Text>
      </Box>
    );
  }
  return (
    <Box paddingTop="1u">
      <Text size="small" breakBehavior="word" preserveWhitespace>
        <RevisionDiffText before={previousText} after={text} locale={locale} />
      </Text>
    </Box>
  );
}
