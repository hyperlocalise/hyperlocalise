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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { invalidateContentEditorTargets } from "../project-file/live-sync/content-editor-live-registry";
import { syncContentEditorQueuesAfterChange } from "@/components/content-editor/project-file/queue-sync/content-editor-queue-sync";
import { translationOriginMessages } from "@/components/content-editor/shared/translation-origin.messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";
import { cn } from "@/lib/primitives/cn";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { diffRevisionText } from "./content-editor-revision-diff";
import { contentEditorSegmentRevisionsMessages as messages } from "./content-editor-segment-revisions.messages";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";

const REVISIONS_PAGE_SIZE = 20;
const UNDO_OPERATION_PREFIX = "undo:";

type RevisionsScope = {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
};

export function segmentRevisionsQueryKey(input: {
  organizationSlug: string;
  projectId: string;
  segmentId: string;
  sourcePath: string;
  targetLocale: string;
}) {
  return [
    "content-editor-segment-revisions",
    input.organizationSlug,
    input.projectId,
    input.segmentId,
    input.sourcePath,
    input.targetLocale,
  ] as const;
}

/** Who wrote a version, as shown on its badge. */
export function revisionAuthorMessage(revision: {
  actor: Pick<CatSegmentRevision["actor"], "kind">;
  provenance: CatSegmentRevision["provenance"];
}) {
  if (revision.actor.kind === "agent" || revision.provenance === "agent") return messages.byAi;
  if (revision.actor.kind === "user") return messages.byHuman;
  if (revision.actor.kind === "api_key") return messages.byApiKey;
  if (revision.provenance === "translation_job") return messages.byJob;
  if (revision.provenance === "import") return messages.byImport;
  return messages.bySystem;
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
    const project = [scope.organizationSlug, scope.projectId];
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["content-editor-segment-revisions", ...project] }),
      queryClient.invalidateQueries({ queryKey: ["content-editor-activity-logs", ...project] }),
      syncContentEditorQueuesAfterChange(
        queryClient,
        { organizationSlug: scope.organizationSlug, projectId: scope.projectId },
        changed,
      ),
      invalidateContentEditorTargets(queryClient, scope),
    ]);
  };

  const showError = (fallback: MessageDescriptor, error: unknown) => {
    const code = errorCode(error);
    const message =
      code === "cat_revision_conflict"
        ? messages.restoreConflict
        : code === "cat_segment_locked"
          ? messages.restoreLocked
          : code === "cat_operation_too_large"
            ? messages.undoTooLarge
            : fallback;
    toast.error(intl.formatMessage(message));
  };

  const items = revisions.data?.pages.flatMap((page) => page.revisions) ?? [];
  const currentId = items.find((revision) => revision.isCurrent)?.id;

  const restore = useMutation({
    mutationFn: (revisionId: string) =>
      scope.client.cat.restoreSegmentRevision(
        scope.organizationSlug,
        scope.projectId,
        segmentId,
        revisionId,
        { sourcePath, targetLocale, expectedCurrentRevisionId: currentId },
      ),
    onSuccess: () => toast.success(intl.formatMessage(messages.restored)),
    onError: (error) => showError(messages.restoreFailed, error),
    onSettled: () => refreshEditor({ segmentIds: [segmentId] }),
  });

  const undo = useMutation({
    mutationFn: (operationId: string) =>
      scope.client.cat.undoOperation(scope.organizationSlug, scope.projectId, operationId),
    onSuccess: (result) => {
      const skipped = result.skippedChangedCount + result.skippedLockedCount;
      toast.success(intl.formatMessage(messages.undoDone, { count: result.restoredCount }), {
        description:
          skipped > 0 ? intl.formatMessage(messages.undoSkipped, { count: skipped }) : undefined,
      });
    },
    onError: (error) => showError(messages.undoFailed, error),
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
      <Title tagName="h3" size="xxsmall" weight="medium">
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
                  <Badge variant={revision.actor.kind === "user" ? "secondary" : "outline"}>
                    <FormattedMessage {...revisionAuthorMessage(revision)} />
                  </Badge>
                  <Text tagName="span" weight="medium" size="inherit">
                    {revision.actor.displayName}
                  </Text>
                  <Text tagName="span" tone="subtle" size="inherit">
                    {formatTimestamp(revision.createdAt, intl)}
                  </Text>
                  <Text tagName="span" tone="subtle" size="inherit">
                    {revision.status}
                  </Text>
                  <Tooltip>
                    <TooltipTrigger render={<Badge variant="outline" />}>
                      <FormattedMessage {...translationOriginMessages[revision.origin]} />
                    </TooltipTrigger>
                    <TooltipContent>{intl.formatMessage(messages.originHint)}</TooltipContent>
                  </Tooltip>
                  {revision.isCurrent ? (
                    <Badge variant="success">
                      <FormattedMessage {...messages.current} />
                    </Badge>
                  ) : null}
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
                <RevisionText text={revision.text} previousText={previous?.text} />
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
function RevisionText({ text, previousText }: { text: string; previousText?: string }) {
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
        {diffRevisionText(previousText, text).map((part, index) => (
          <span
            key={index}
            className={cn(
              part.kind === "added" && "bg-success-muted",
              part.kind === "removed" && "bg-destructive-muted text-destructive line-through",
            )}
          >
            {part.text}
          </span>
        ))}
      </Text>
    </Box>
  );
}
