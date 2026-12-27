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
import { ArrowCounterClockwiseIcon, CaretDownIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  Timeline,
  TimelineEntry,
  TimelineSkeleton,
  type TimelineAction,
  type TimelineActor,
} from "@/components/ui/timeline";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { WrittenBy } from "@/components/ui/written-by";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { TRANSLATION_ORIGIN_WRITERS } from "@/packages/strings/describing-strings/translation-origin-writer";
import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";
import type {
  ActivityLogActor,
  ActivityLogItem,
} from "@/packages/workspace/following-activity/activity-log-list";

import {
  SEGMENT_ACTIVITY_FILTERS,
  type SegmentActivityFilter,
  type SegmentActivityKind,
} from "./activity-kinds";
import type { SavedVersion } from "./saved-version";
import {
  matchesStringHistoryFilter,
  type HistoryCause,
  type HistorySave,
  type StringHistoryEntry,
} from "./string-history-entries";
import { stringHistoryMessages as messages } from "./string-history.messages";
import { VersionStatus } from "./version-status";

/** Who a row names. Our jobs and agents are the one agent that people know. */
export function historyActor(
  actor: SavedVersion["actor"] | ActivityLogActor,
  provenance?: SavedVersion["provenance"],
): TimelineActor {
  if (provenance === "translation_job" || provenance === "agent") return { kind: "agent" };
  switch (actor.kind) {
    case "user":
      return { kind: "user", name: actor.displayName, userId: actor.userId };
    case "agent":
      return { kind: "agent" };
    case "api_key":
      return { kind: "api_key", name: actor.displayName };
    default:
      return { kind: "system", name: actor.displayName };
  }
}

const KIND_ACTIONS: Record<SegmentActivityKind, TimelineAction> = {
  approval: "approve",
  send_back: "send_back",
  qa_override: "edit",
  lock: "lock",
  visibility: "hide",
  edit: "edit",
  comment: "comment",
  qa: "qa",
  other: "edit",
};

/** What someone did to a string, from its activity log. */
export function historyEventTitle(item: ActivityLogItem): MessageDescriptor {
  switch (item.eventType) {
    case "string_segment_translation_updated":
      return item.payload.change === "added" ? messages.added : messages.edited;
    case "string_segment_approved":
      return messages.approved;
    case "string_segment_status_changed":
      return statusTitle(String(item.payload.nextStatus), item.payload.sentBack === true);
    case "string_segment_source_approved":
      return messages.sourceApproved;
    case "string_segment_source_review_requested":
      return messages.sourceSentBack;
    case "string_segment_locked":
      return messages.locked;
    case "string_segment_unlocked":
      return messages.unlocked;
    case "string_segment_hidden":
      return messages.hidden;
    case "string_segment_unhidden":
      return messages.unhidden;
    case "string_segment_commented":
      return messages.commented;
    case "string_segment_qa_finding_ignored":
      return messages.qaIgnored;
    case "string_segment_qa_finding_reopened":
      return messages.qaReopened;
    case "string_segment_qa_error_marked":
      return messages.qaMarked;
    case "string_segment_qa_error_removed":
      return messages.qaRemoved;
    case "string_segment_qa_finding_reclassified":
      return messages.qaReclassified;
    default:
      return messages.other;
  }
}

/** The icon for something in a string's activity log. */
export function historyEventAction(kind: SegmentActivityKind): TimelineAction {
  return KIND_ACTIONS[kind];
}

function statusTitle(status: string, sentBack: boolean): MessageDescriptor {
  if (status === "approved" || status === "reviewed") return messages.approved;
  if (sentBack) return messages.sentBack;
  return status === "rejected" ? messages.rejected : messages.statusChanged;
}

const CAUSE_ACTIONS: Record<HistoryCause, TimelineAction> = {
  added: "add",
  edited: "edit",
  imported: "import",
  translated: "add",
  restored: "restore",
  undone: "restore",
};

type TextEntry = Extract<StringHistoryEntry, { type: "text" }>;

function textAction({ kind, cause }: TextEntry, first: HistorySave): TimelineAction {
  if (kind === "approval") return "approve";
  // A job can also change a translation that was there.
  return cause === "translated" && first.before ? "edit" : CAUSE_ACTIONS[cause];
}

function textTitle({ cause, kind, saves, restoredFrom }: TextEntry): MessageDescriptor {
  switch (cause) {
    case "added":
      return messages.added;
    case "edited":
      return kind === "approval" ? messages.editedAndApproved : messages.edited;
    case "imported":
      return messages.imported;
    case "translated":
      return saves[0].version.sourceJobId ? messages.translatedInJob : messages.translated;
    case "restored":
      return restoredFrom ? messages.restoredFrom : messages.restored;
    case "undone":
      return messages.undone;
    default:
      return assertNever(cause);
  }
}

const FILTER_LABELS: Record<SegmentActivityFilter, MessageDescriptor> = {
  all: messages.filterAll,
  approvals: messages.filterApprovals,
  edits: messages.filterEdits,
  comments: messages.filterComments,
};

export type StringHistoryProps = {
  /** Newest first, from `readStringHistory`. Undefined while they load. */
  entries: readonly StringHistoryEntry[] | undefined;
  /** The history could not be loaded. */
  failed?: boolean;
  onRetry: () => void;
  /** The language of the translation. */
  locale: string;
  filter: SegmentActivityFilter;
  onFilterChange: (filter: SegmentActivityFilter) => void;
  /** Why the text can't change, such as a `LockedNote`. It stands on top, and no row has a button. */
  lockedNote?: ReactNode;
  /** Left out for a string whose versions we don't keep, or for someone who may only look. */
  onRestore?: (versionId: string) => void;
  restoringId?: string;
  /** Undoes everything that one action changed, also in other strings. Left out, there is no Undo. */
  onUndoEverywhere?: (operationId: string) => void;
  /** A version is being restored, or a change undone. */
  busy?: boolean;
  /** What an action on a version did, or what went wrong, shown in its row. */
  noticeOf?: (version: SavedVersion) => ReactNode;
  /** Beside "Current", such as that it was just restored. */
  currentMark?: ReactNode;
  /** Set while there are older rows. */
  onLoadOlder?: () => void;
  isLoadingOlder?: boolean;
  olderFailed?: boolean;
  /** Fixes today, for stories and tests. */
  now?: number;
};

/** Everything that happened to one string in one language, and the way back to each text. */
export function StringHistory({
  entries,
  failed = false,
  onRetry,
  filter,
  onFilterChange,
  lockedNote,
  onRestore,
  onUndoEverywhere,
  onLoadOlder,
  isLoadingOlder = false,
  olderFailed = false,
  now,
  ...row
}: StringHistoryProps) {
  const intl = useIntl();
  const [pendingUndo, setPendingUndo] = useState<string | null>(null);

  if (failed) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={onRetry}
      />
    );
  }
  if (!entries) return <TimelineSkeleton />;

  const visible = entries.filter((entry) => matchesStringHistoryFilter(entry, filter));
  // One row that has the text the string has now, also after an approval of the same text.
  const currentId = entries.find(
    (entry) => entry.type === "text" && entry.saves[0].isCurrentText,
  )?.id;

  return (
    <Rows spacing="2u">
      {lockedNote}
      <SegmentedControl<SegmentActivityFilter>
        size="xs"
        value={filter}
        onValueChange={onFilterChange}
        aria-label={intl.formatMessage(messages.filterLabel)}
      >
        {SEGMENT_ACTIVITY_FILTERS.map((value) => (
          <SegmentedControlItem key={value} value={value}>
            {intl.formatMessage(FILTER_LABELS[value])}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>

      {visible.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...(entries.length === 0 ? messages.empty : messages.filterEmpty)} />
        </Text>
      ) : (
        <Timeline
          items={visible}
          keyOf={(entry) => entry.id}
          timeOf={(entry) => entry.at}
          now={now}
        >
          {(entry) => (
            <HistoryRow
              {...row}
              entry={entry}
              isCurrent={entry.id === currentId}
              onRestore={lockedNote ? undefined : onRestore}
              onUndoEverywhere={lockedNote || !onUndoEverywhere ? undefined : setPendingUndo}
            />
          )}
        </Timeline>
      )}

      {olderFailed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.olderError} />}
          onRetry={onLoadOlder}
          retrying={isLoadingOlder}
        />
      ) : onLoadOlder ? (
        <Row spacing="1u">
          <Button size="sm" variant="outline" pending={isLoadingOlder} onClick={onLoadOlder}>
            <FormattedMessage {...messages.older} />
          </Button>
        </Row>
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
          if (pendingUndo) onUndoEverywhere?.(pendingUndo);
          setPendingUndo(null);
        }}
      />
    </Rows>
  );
}

type RowProps = Pick<
  StringHistoryProps,
  "locale" | "onRestore" | "restoringId" | "onUndoEverywhere" | "busy" | "noticeOf" | "currentMark"
> & { isCurrent: boolean };

function HistoryRow({ entry, ...props }: RowProps & { entry: StringHistoryEntry }) {
  switch (entry.type) {
    case "text":
      return <TextRow {...props} entry={entry} />;
    case "status":
      return <StatusRow {...props} entry={entry} />;
    case "event":
      return <EventRow entry={entry} />;
    default:
      return assertNever(entry);
  }
}

function TextRow({
  entry,
  locale,
  isCurrent,
  onRestore,
  restoringId,
  onUndoEverywhere,
  busy,
  noticeOf,
  currentMark,
}: RowProps & { entry: TextEntry }) {
  const intl = useIntl();
  const [last] = entry.saves;
  const { version } = last;
  const first = entry.saves.at(-1)!;
  const { beforeRestore } = entry;
  const changedOthers = version.operationId !== null && entry.stringCount !== 1;

  const actions = [
    onRestore && !last.isCurrentText ? (
      <RestoreButton
        key="restore"
        version={version}
        onRestore={onRestore}
        restoringId={restoringId}
        busy={busy}
      />
    ) : null,
    onRestore && isCurrent && beforeRestore ? (
      <Button
        key="undo"
        size="xs"
        variant="outline"
        disabled={busy}
        onClick={() => onRestore(beforeRestore.id)}
      >
        <ArrowCounterClockwiseIcon data-icon="inline-start" />
        <FormattedMessage {...messages.undoRestore} />
      </Button>
    ) : null,
    onUndoEverywhere && version.operationId && changedOthers ? (
      <Button
        key="everywhere"
        size="xs"
        variant="outline"
        disabled={busy}
        onClick={() => onUndoEverywhere(version.operationId!)}
      >
        {entry.stringCount ? (
          <FormattedMessage {...messages.undoCount} values={{ count: entry.stringCount }} />
        ) : (
          <FormattedMessage {...messages.undo} />
        )}
      </Button>
    ) : null,
  ].filter(Boolean);

  return (
    <TimelineEntry
      actor={historyActor(version.actor, version.provenance)}
      action={textAction(entry, first)}
      at={entry.at}
      data-activity-kind={entry.kind}
      flash={isCurrent && Boolean(currentMark)}
      title={(name) => (
        <FormattedMessage
          {...textTitle(entry)}
          values={{
            name,
            date: entry.restoredFrom ? formatTimestamp(entry.restoredFrom.createdAt, intl) : "",
          }}
        />
      )}
      details={
        <>
          <Tooltip>
            <TooltipTrigger render={<Text tagName="span" size="inherit" />}>
              <WrittenBy writer={TRANSLATION_ORIGIN_WRITERS[version.origin]} />
            </TooltipTrigger>
            <TooltipContent>{intl.formatMessage(messages.originHint)}</TooltipContent>
          </Tooltip>
          <VersionStatus status={version.status} />
          {isCurrent ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.current} />
            </Badge>
          ) : null}
          {isCurrent ? currentMark : null}
          {entry.editedAfterApproval ? (
            <Badge intent="warning" appearance="muted">
              <FormattedMessage {...messages.editedAfterApproval} />
            </Badge>
          ) : null}
          {entry.kind === "qa_override" ? (
            <Text tagName="span" size="inherit" tone="warn">
              <FormattedMessage {...messages.savedPastQa} />
            </Text>
          ) : null}
        </>
      }
      actions={actions.length > 0 ? actions : null}
      notice={entry.saves.map((save) => noticeOf?.(save.version)).find(Boolean)}
    >
      <SavedText before={first.before} after={version.text} locale={locale} />
      {entry.saves.length > 1 ? (
        <Collapsible>
          <CollapsibleTrigger variant="text" size="xsmall">
            <FormattedMessage {...messages.edits} values={{ count: entry.saves.length }} />
            <CaretDownIcon aria-hidden className="size-3 group-aria-expanded:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent paddingTop="1u">
            <List ordered spacing="1.5u">
              {entry.saves.map((save) => (
                <Box key={save.version.id} tagName="li" border="start" paddingStart="1.5u">
                  <Row spacing="1u" alignY="center" align="spaceBetween">
                    <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                      {intl.formatDate(save.version.createdAt, { timeStyle: "short" })}
                    </Text>
                    {onRestore && !save.isCurrentText ? (
                      <RestoreButton
                        version={save.version}
                        onRestore={onRestore}
                        restoringId={restoringId}
                        busy={busy}
                      />
                    ) : null}
                  </Row>
                  <SavedText before={save.before} after={save.version.text} locale={locale} />
                </Box>
              ))}
            </List>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </TimelineEntry>
  );
}

function StatusRow({
  entry,
  onRestore,
  restoringId,
  busy,
  noticeOf,
}: RowProps & { entry: Extract<StringHistoryEntry, { type: "status" }> }) {
  const { version, isCurrentText } = entry.save;
  const title = statusTitle(version.status, entry.sentBack);
  return (
    <TimelineEntry
      actor={historyActor(version.actor)}
      action={KIND_ACTIONS[entry.kind]}
      at={entry.at}
      data-activity-kind={entry.kind}
      title={(name) => <FormattedMessage {...title} values={{ name }} />}
      details={title === messages.approved ? null : <VersionStatus status={version.status} />}
      actions={
        onRestore && !isCurrentText ? (
          <RestoreButton
            version={version}
            onRestore={onRestore}
            restoringId={restoringId}
            busy={busy}
          />
        ) : null
      }
      notice={noticeOf?.(version)}
    />
  );
}

function EventRow({ entry }: { entry: Extract<StringHistoryEntry, { type: "event" }> }) {
  const { item, kind } = entry;
  const title = historyEventTitle(item);
  const { nextStatus } = item.payload;
  return (
    <TimelineEntry
      actor={historyActor(item.actor)}
      action={historyEventAction(kind)}
      at={entry.at}
      data-activity-kind={kind}
      title={(name) => <FormattedMessage {...title} values={{ name }} />}
      details={
        typeof nextStatus === "string" && title !== messages.approved ? (
          <VersionStatus status={nextStatus} />
        ) : null
      }
    >
      {entry.textNotKept ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.textNotKept} />
        </Text>
      ) : null}
    </TimelineEntry>
  );
}

function RestoreButton({
  version,
  onRestore,
  restoringId,
  busy,
}: {
  version: SavedVersion;
  onRestore: (versionId: string) => void;
  restoringId?: string;
  busy?: boolean;
}) {
  return (
    <Button size="xs" variant="outline" disabled={busy} onClick={() => onRestore(version.id)}>
      <ArrowCounterClockwiseIcon data-icon="inline-start" />
      <FormattedMessage {...(restoringId === version.id ? messages.restoring : messages.restore)} />
    </Button>
  );
}

/** A text marked against the one before it, when that one is known. */
function SavedText({
  before,
  after,
  locale,
}: {
  before: string | undefined;
  after: string;
  locale: string;
}) {
  if (!after && !before) {
    return (
      <Text size="small" fontStyle="italic" tone="subtle">
        <FormattedMessage {...messages.emptyText} />
      </Text>
    );
  }
  return (
    <Text
      size="small"
      lineHeight="relaxed"
      breakBehavior="word"
      preserveWhitespace
      lang={locale}
      dir="auto"
    >
      <RevisionDiffText before={before ?? after} after={after} locale={locale} />
    </Text>
  );
}
