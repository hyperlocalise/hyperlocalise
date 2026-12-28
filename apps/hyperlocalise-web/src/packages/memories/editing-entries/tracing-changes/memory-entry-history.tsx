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
import { contentLang } from "@/lib/i18n/content-language";
import { ChangedText } from "@/components/ui/changed-text";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { useMemo, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Timeline, TimelineEntry, type TimelineAction } from "@/components/ui/timeline";
import { TypographyP } from "@/components/ui/typography";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import type { MemoryEntryEvent } from "../memory-entry-details";
import { memoryEntrySheetMessages as sheetMessages } from "../memory-entry-sheet.messages";
import { memoryEntryHistoryMessages as messages } from "./memory-entry-history.messages";

const EVENTS = {
  created: { action: "add", by: messages.created, automatic: messages.createdAutomatically },
  updated: { action: "edit", by: messages.updated, automatic: messages.updatedAutomatically },
  reviewed: {
    action: "approve",
    by: messages.reviewed,
    automatic: messages.reviewedAutomatically,
  },
  imported: {
    action: "import",
    by: messages.imported,
    automatic: messages.importedAutomatically,
  },
  synced: { action: "import", by: messages.synced, automatic: messages.syncedAutomatically },
} as const satisfies Record<
  MemoryEntryEvent["eventType"],
  { action: TimelineAction; by: MessageDescriptor; automatic: MessageDescriptor }
>;

const isTextField = (field: string) => field === "sourceText" || field === "targetText";

/** One text of a version: what changed in it, or all of it when nothing came before. */
function VersionText({
  label,
  before,
  after,
  locale,
}: {
  label: ReactNode;
  before?: string;
  after: string;
  locale: string;
}) {
  return (
    <Box>
      <TypographyP size="xsmall" tone="subtle">
        {label}
      </TypographyP>
      <TypographyP size="small">
        <bdi lang={contentLang(locale)} className="wrap-anywhere">
          {before === undefined ? (
            after
          ) : (
            <RevisionDiffText before={before} after={after} locale={locale} />
          )}
        </bdi>
      </TypographyP>
    </Box>
  );
}

function VersionTexts({ event }: { event: MemoryEntryEvent }) {
  const intl = useIntl();
  const { before, after } = event;
  if (!after) {
    return event.changedFields.some(isTextField) ? (
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage {...sheetMessages.textsNotKept} />
      </TypographyP>
    ) : null;
  }
  const pair = (texts: typeof after) =>
    `${formatLocaleOptionLabel(intl, texts.sourceLocale)} → ${formatLocaleOptionLabel(intl, texts.targetLocale)}`;
  return (
    <>
      {before && pair(before) !== pair(after) ? (
        <TypographyP size="small">
          <ChangedText whole before={pair(before)} after={pair(after)} />
        </TypographyP>
      ) : null}
      {before?.sourceText !== after.sourceText ? (
        <VersionText
          label={<FormattedMessage {...sheetMessages.sourceTextLabel} />}
          before={before?.sourceText}
          after={after.sourceText}
          locale={after.sourceLocale}
        />
      ) : null}
      {before?.targetText !== after.targetText ? (
        <VersionText
          label={<FormattedMessage {...sheetMessages.targetTextLabel} />}
          before={before?.targetText}
          after={after.targetText}
          locale={after.targetLocale}
        />
      ) : null}
    </>
  );
}

type HistoryProps = {
  canRestore: boolean;
  isRestoring: boolean;
  onRestore: (version: number) => void;
  /** The version that was not restored, and the notice that says so. */
  failedVersion?: number;
  failure?: ReactNode;
  /** Shows on the version that was just restored. */
  restoredMarkAt?: (version: number) => ReactNode;
};

/** An entry's changes, newest first, with a way back to the texts of an earlier version. */
export function MemoryEntryHistory({
  events,
  now,
  ...props
}: HistoryProps & {
  /** Oldest first, as the server gives them. */
  events: readonly MemoryEntryEvent[];
  /** Fixes today, for stories and tests. */
  now?: number;
}) {
  const newestFirst = useMemo(() => events.toReversed(), [events]);
  return (
    <Box tagName="section" display="grid" spacing="1.5u">
      <TypographyP size="small" weight="medium">
        <FormattedMessage {...sheetMessages.auditTitle} />
      </TypographyP>
      {newestFirst.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...sheetMessages.auditEmpty} />
        </TypographyP>
      ) : (
        <Timeline
          items={newestFirst}
          keyOf={(event) => event.id}
          timeOf={(event) => event.occurredAt}
          now={now}
        >
          {(event) => (
            <HistoryEntry event={event} isCurrent={event === newestFirst[0]} {...props} />
          )}
        </Timeline>
      )}
    </Box>
  );
}

function HistoryEntry({
  event,
  isCurrent,
  canRestore,
  isRestoring,
  onRestore,
  failedVersion,
  failure,
  restoredMarkAt,
}: HistoryProps & { event: MemoryEntryEvent; isCurrent: boolean }) {
  const { action, by, automatic } = EVENTS[event.eventType];
  const restoredFrom = event.attributes.restoredFromVersion;
  const isRestored = typeof restoredFrom === "number";
  const isByPerson = event.actorDisplayName !== null;
  return (
    <TimelineEntry
      actor={
        event.actorDisplayName !== null
          ? { kind: "user", name: event.actorDisplayName }
          : { kind: "system", name: "" }
      }
      action={isRestored ? "restore" : action}
      at={event.occurredAt}
      title={(name) =>
        isRestored && isByPerson ? (
          <FormattedMessage {...messages.restored} values={{ name, version: restoredFrom }} />
        ) : isByPerson ? (
          <FormattedMessage {...by} values={{ name }} />
        ) : (
          <FormattedMessage {...automatic} />
        )
      }
      details={
        <>
          <FormattedMessage {...messages.version} values={{ version: event.version }} />
          {isCurrent ? (
            <Badge variant="secondary">
              <FormattedMessage {...sheetMessages.currentVersion} />
            </Badge>
          ) : null}
          {restoredMarkAt?.(event.version)}
        </>
      }
      actions={
        canRestore && event.restorable ? (
          <Button
            size="xs"
            variant="outline"
            disabled={isRestoring}
            onClick={() => onRestore(event.version)}
          >
            <ArrowCounterClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...sheetMessages.restoreVersion} />
          </Button>
        ) : null
      }
      notice={event.version === failedVersion ? failure : null}
    >
      <VersionTexts event={event} />
    </TimelineEntry>
  );
}
