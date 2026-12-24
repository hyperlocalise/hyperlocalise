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
import { ChangedText } from "@/components/ui/changed-text";
import type { ReactNode } from "react";
import { FormattedDate, FormattedMessage, useIntl } from "react-intl";

import type {
  MemoryEntryAuditEventRecord,
  MemoryEntryDetailResponse,
} from "@/api/routes/memory/memory.schema";
import { RevisionDiffText } from "@/components/content-editor/activity-log/content-editor-revision-diff-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { TypographyP } from "@/components/ui/typography";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { tmEntryDetailMessages as messages } from "./tm-entry-detail.messages";

const EVENT_MESSAGES = {
  created: messages.eventCreated,
  updated: messages.eventUpdated,
  reviewed: messages.eventReviewed,
  imported: messages.eventImported,
  synced: messages.eventSynced,
} satisfies Record<MemoryEntryAuditEventRecord["eventType"], unknown>;

const isTextField = (field: string) => field === "sourceText" || field === "targetText";

function EventTitle({ event }: { event: MemoryEntryAuditEventRecord }) {
  const restoredFrom = event.attributes.restoredFromVersion;
  return typeof restoredFrom === "number" ? (
    <FormattedMessage {...messages.eventRestored} values={{ version: restoredFrom }} />
  ) : (
    <FormattedMessage {...EVENT_MESSAGES[event.eventType]} />
  );
}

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
        <bdi lang={locale} className="wrap-anywhere">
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

function VersionTexts({ event }: { event: MemoryEntryAuditEventRecord }) {
  const intl = useIntl();
  const { before, after } = event;
  if (!after) {
    return event.changedFields.some(isTextField) ? (
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage {...messages.textsNotKept} />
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
          label={<FormattedMessage {...messages.sourceTextLabel} />}
          before={before?.sourceText}
          after={after.sourceText}
          locale={after.sourceLocale}
        />
      ) : null}
      {before?.targetText !== after.targetText ? (
        <VersionText
          label={<FormattedMessage {...messages.targetTextLabel} />}
          before={before?.targetText}
          after={after.targetText}
          locale={after.targetLocale}
        />
      ) : null}
    </>
  );
}

/** An entry's changes, oldest first, with a way back to the texts of an earlier version. */
export function TmEntryHistory({
  detail,
  canRestore,
  isRestoring,
  onRestore,
  failedVersion,
  failure,
  restoredMarkAt,
}: {
  detail: MemoryEntryDetailResponse;
  canRestore: boolean;
  isRestoring: boolean;
  onRestore: (version: number) => void;
  /** The version that was not restored, and the notice that says so. */
  failedVersion?: number;
  failure?: ReactNode;
  /** Shows on the version that was just restored. */
  restoredMarkAt?: (version: number) => ReactNode;
}) {
  const intl = useIntl();
  const events = detail.auditEvents;
  return (
    <Box tagName="section" display="grid" spacing="1u">
      <TypographyP size="small" weight="medium">
        <FormattedMessage {...messages.auditTitle} />
      </TypographyP>
      {events.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.auditEmpty} />
        </TypographyP>
      ) : (
        <List ordered spacing="1.5u">
          {events.map((event, index) => (
            <Box tagName="li" key={event.id} display="grid" spacing="0.25u">
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
                <TypographyP size="small" weight="medium">
                  <EventTitle event={event} />
                </TypographyP>
                {index === events.length - 1 ? (
                  <Badge variant="outline">
                    <FormattedMessage {...messages.currentVersion} />
                  </Badge>
                ) : null}
                {restoredMarkAt?.(event.version)}
              </Row>
              <TypographyP size="xsmall" tone="subtle">
                {event.actorDisplayName ??
                  intl.formatMessage(
                    event.actorKind === "system" ? messages.automaticActor : messages.unknownActor,
                  )}
                {" · "}
                <FormattedDate
                  value={event.occurredAt}
                  year="numeric"
                  month="short"
                  day="numeric"
                  hour="numeric"
                  minute="2-digit"
                />
              </TypographyP>
              <VersionTexts event={event} />
              {canRestore && event.restorable ? (
                <Box>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    disabled={isRestoring}
                    onClick={() => onRestore(event.version)}
                  >
                    <FormattedMessage {...messages.restoreVersion} />
                  </Button>
                </Box>
              ) : null}
              {event.version === failedVersion ? failure : null}
            </Box>
          ))}
        </List>
      )}
    </Box>
  );
}
