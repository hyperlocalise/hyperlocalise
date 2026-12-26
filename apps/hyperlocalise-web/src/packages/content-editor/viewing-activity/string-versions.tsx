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
import { ArrowCounterClockwiseIcon, KeyIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { JobsIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WrittenBy } from "@/components/ui/written-by";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { TRANSLATION_ORIGIN_WRITERS } from "@/packages/strings/describing-strings/translation-origin-writer";
import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";
import { savedStatusMessages } from "@/packages/strings/describing-strings/saved-status.messages";

import type { ActivityActorKind, SavedVersion } from "./saved-version";
import { contentEditorSegmentRevisionsMessages as messages } from "./string-versions.messages";

const UNDO_OPERATION_PREFIX = "undo:";

/** Who saved a version or made a change. Who wrote the text is another question: see `WrittenBy`. */
export function RevisionActor({
  actor,
  provenance,
}: {
  actor: { kind: ActivityActorKind; displayName: string; userId?: string | null };
  provenance?: SavedVersion["provenance"];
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
  draft: { kind: "queued", label: savedStatusMessages.statusDraft },
  needs_review: { kind: "waiting", label: savedStatusMessages.statusNeedsReview },
  approved: { kind: "done", label: savedStatusMessages.approved },
  rejected: { kind: "failed", label: savedStatusMessages.statusRejected },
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

/** Every version of a translation, newest first, each with what it changed. */
export function StringVersions({
  versions,
  failed = false,
  onRetry,
  targetLocale,
  busy = false,
  restoringId,
  onRestore,
  onUndo,
  noticeOf,
  currentMark,
  onLoadMore,
  isLoadingMore = false,
}: {
  /** Undefined while they load. */
  versions: readonly SavedVersion[] | undefined;
  /** The versions could not be loaded. */
  failed?: boolean;
  onRetry: () => void;
  targetLocale: string;
  /** A version is being restored, or a change undone. */
  busy?: boolean;
  restoringId?: string;
  onRestore: (versionId: string) => void;
  /** Undoes everything that one action changed, also in other strings. Left out, there is no Undo. */
  onUndo?: (operationId: string) => void;
  /** What an action on a version did, or what went wrong, shown in it. */
  noticeOf?: (version: SavedVersion) => ReactNode;
  /** Beside "Current", such as that it was just restored. */
  currentMark?: ReactNode;
  /** Set while there are older versions. */
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
}) {
  const intl = useIntl();
  const [pendingUndo, setPendingUndo] = useState<string | null>(null);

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
      {failed ? (
        <Row role="alert" spacing="1u" alignY="center" textSize="xsmall">
          <FormattedMessage {...messages.loadError} />
          <Button size="sm" variant="outline" onClick={onRetry}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </Row>
      ) : versions === undefined ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...messages.loading} />
        </Text>
      ) : versions.length === 0 ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.empty} />
        </Text>
      ) : (
        <List ordered spacing="1.5u">
          {versions.map((revision, index) => {
            const previous = versions[index + 1];
            const notice = noticeOf?.(revision);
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
                  {revision.isCurrent ? currentMark : null}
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
                      onClick={() => onRestore(revision.id)}
                    >
                      {restoringId === revision.id ? (
                        <FormattedMessage {...messages.restoring} />
                      ) : (
                        <FormattedMessage {...messages.restore} />
                      )}
                    </Button>
                  ) : null}
                  {revision.operationId && onUndo ? (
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
                {notice ? <Box paddingTop="1u">{notice}</Box> : null}
              </Box>
            );
          })}
        </List>
      )}
      {onLoadMore ? (
        <Button size="sm" variant="outline" disabled={isLoadingMore} onClick={onLoadMore}>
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
          if (pendingUndo) onUndo?.(pendingUndo);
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
