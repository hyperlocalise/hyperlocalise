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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useState, useTransition } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { ContentEditorOccurrenceBadge } from "@/components/content-editor/groups/content-editor-occurrence-badge";
import { contentEditorRepeatCount } from "@/components/content-editor/groups/content-editor-repeat-count";
import { ContentEditorPresenceField } from "@/components/content-editor/presence/content-editor-presence-field";
import { ContentEditorOutsideTaskBadge } from "@/components/content-editor/segment/content-editor-outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/components/content-editor/segment/content-editor-source-review";
import { isContentEditorSegmentReadOnly } from "@/components/content-editor/shared/content-editor-segment-read-only";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";

import { contentEditorFileViewMessages as m } from "./content-editor-file-view.messages";
import {
  groupOfficeSegments,
  officeFieldText,
  officeSegmentPosition,
  officeTargetFromFieldText,
  type OfficeSegmentGroup,
} from "./content-editor-office-segment-fields";

export type ContentEditorOfficeSegmentFieldsConfig = {
  /** Segments of the file in file order, with unsaved edits applied. */
  segments: readonly ContentEditorSegment[];
  dirtySegmentIds: ReadonlySet<string>;
  canEdit: boolean;
  hasMore: boolean;
  onLoadMore?: () => void;
  onChange: (segmentId: string, targetText: string) => void;
  /** Saves each segment's current text as a draft. Failed segments stay dirty. */
  onSaveDrafts: (segmentIds: string[]) => Promise<void>;
};

function groupHeading(intl: IntlShape, group: OfficeSegmentGroup) {
  const values = { number: group.number };
  switch (group.kind) {
    case "slide":
      return intl.formatMessage(m.officeGroupSlide, values);
    case "notes":
      return intl.formatMessage(m.officeGroupNotes, values);
    case "document":
      return intl.formatMessage(m.officeGroupDocument);
    case "header":
      return intl.formatMessage(m.officeGroupHeader, values);
    case "footer":
      return intl.formatMessage(m.officeGroupFooter, values);
    case "footnotes":
      return intl.formatMessage(m.officeGroupFootnotes);
    case "endnotes":
      return intl.formatMessage(m.officeGroupEndnotes);
    case "comments":
      return intl.formatMessage(m.officeGroupComments);
    case "sheet":
      return group.name ?? intl.formatMessage(m.officeGroupOther);
    case "page":
      return intl.formatMessage(m.officeGroupPage, values);
    case "other":
      return group.name ?? intl.formatMessage(m.officeGroupOther);
  }
}

function fieldLabel(intl: IntlShape, key: string) {
  const position = officeSegmentPosition(key);
  if (!position) {
    return key;
  }
  if ("cell" in position) {
    return position.cell;
  }
  if ("block" in position) {
    return intl.formatMessage(m.pdfBlock, { number: position.block });
  }
  return intl.formatMessage(m.officeParagraph, { number: position.paragraph });
}

/**
 * Lists every paragraph or cell of an Office file as a field. Each field is one segment, so
 * every edit maps to exactly one place in the generated file.
 */
export function ContentEditorOfficeSegmentFieldsPane({
  segments,
  dirtySegmentIds,
  canEdit,
  hasMore,
  onLoadMore,
  onChange,
  onSaveDrafts,
}: ContentEditorOfficeSegmentFieldsConfig) {
  const intl = useIntl();
  const [isSaving, startSaving] = useTransition();
  const [failedSegmentIds, setFailedSegmentIds] = useState<ReadonlySet<string>>(new Set());
  const dirtyIds = segments.flatMap((segment) =>
    dirtySegmentIds.has(segment.id) ? [segment.id] : [],
  );
  const failedCount = dirtyIds.filter((id) => failedSegmentIds.has(id)).length;

  function saveDrafts() {
    startSaving(async () => {
      await onSaveDrafts(dirtyIds).catch(() => undefined);
      // Saved segments leave the dirty set, so any still dirty are reported as failed.
      setFailedSegmentIds(new Set(dirtyIds));
    });
  }

  return (
    <Box tagName="section" display="flex" height="full" minHeight="0" flexDirection="column">
      <Box
        tagName="header"
        display="flex"
        flexSize="fixed"
        flexWrap="wrap"
        alignY="center"
        alignX="spaceBetween"
        spacing="1u"
        border="bottom"
        paddingX="1.5u"
        paddingY="1u"
      >
        <Box minWidth="0">
          <Title tagName="h2" typographyRole="group-title">
            <FormattedMessage {...m.officeSegmentsHeading} />
          </Title>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...m.officeSegmentsHint} />
          </Text>
        </Box>
        {canEdit ? (
          <Button
            type="button"
            size="xs"
            pending={isSaving}
            disabled={dirtyIds.length === 0}
            onClick={saveDrafts}
          >
            <FormattedMessage {...m.officeSaveDrafts} values={{ count: dirtyIds.length }} />
          </Button>
        ) : null}
        {failedCount > 0 && !isSaving ? (
          <Box tagName="p" role="alert" width="full" textSize="xsmall" textTone="critical">
            <FormattedMessage {...m.officeSaveDraftsFailed} values={{ count: failedCount }} />
          </Box>
        ) : null}
      </Box>
      <Box minHeight="0" flexSize="grow" overflow="scrollY" padding="1.5u">
        <List ordered spacing="2u">
          {groupOfficeSegments(segments).map((run, runIndex) => (
            <Rows tagName="li" key={`${run.group.id}:${runIndex}`} spacing="1u">
              <Title tagName="h3" typographyRole="label-title" tone="subtle">
                {groupHeading(intl, run.group)}
              </Title>
              <Box
                tagName="ol"
                display="flex"
                flexDirection="column"
                spacing="1.5u"
                border="start"
                paddingStart="1.5u"
              >
                {run.segments.map((segment) => {
                  const readOnly = !canEdit || isContentEditorSegmentReadOnly(segment) || isSaving;
                  const label = fieldLabel(intl, segment.key);
                  const sourceText = officeFieldText(segment.sourceText);
                  return (
                    <Rows tagName="li" key={segment.id} spacing="0.5u">
                      <Row
                        tagName="span"
                        spacing="1u"
                        alignY="center"
                        textSize="xxsmall"
                        textWeight="medium"
                        textTone="subtle"
                        textNumeric="tabular"
                      >
                        {label}
                        {/* Grouped, this field saves to every identical paragraph. */}
                        {contentEditorRepeatCount(segment) > 0 ? (
                          <ContentEditorOccurrenceBadge
                            count={contentEditorRepeatCount(segment)}
                            divergent={Boolean(
                              segment.divergentLocales?.includes(segment.targetLocale),
                            )}
                          />
                        ) : null}
                        {canEdit && segment.outsideTask && !segment.isLocked ? (
                          <ContentEditorOutsideTaskBadge size="sm" />
                        ) : null}
                        {segment.sourceReviewPending ? (
                          <ContentEditorSourceReviewBadge size="sm" />
                        ) : null}
                      </Row>
                      <Text size="xsmall" preserveWhitespace tone="subtle">
                        <MessageText text={sourceText} />
                      </Text>
                      <ContentEditorPresenceField
                        segmentIds={[segment.id]}
                        targetLocale={segment.targetLocale}
                      >
                        <Textarea
                          aria-label={label}
                          aria-invalid={
                            failedSegmentIds.has(segment.id) && dirtySegmentIds.has(segment.id)
                          }
                          placeholder={sourceText}
                          value={officeFieldText(segment.targetText)}
                          readOnly={readOnly}
                          minHeight="line"
                          onChange={(event) =>
                            onChange(
                              segment.id,
                              officeTargetFromFieldText(event.target.value, segment.sourceText),
                            )
                          }
                        />
                      </ContentEditorPresenceField>
                    </Rows>
                  );
                })}
              </Box>
            </Rows>
          ))}
        </List>
        {hasMore && onLoadMore ? (
          <Box paddingTop="2u">
            <Button type="button" variant="outline" size="xs" onClick={onLoadMore}>
              <FormattedMessage {...m.officeLoadMoreSegments} />
            </Button>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
