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
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { useState, useTransition } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { ContentEditorOccurrenceBadge } from "@/packages/strings/describing-strings/occurrence-badge";
import { contentEditorRepeatCount } from "@/packages/strings/describing-strings/repeat-count";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/packages/strings/describing-strings/source-review";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";

import { officeFilesMessages } from "./office-files.messages";
import { pdfFileViewerMessages } from "@/packages/content-editor/showing-files/pdf-file-viewer.messages";
import {
  groupOfficeSegments,
  officeFieldText,
  officeSegmentPosition,
  officeTargetFromFieldText,
  type OfficeSegmentGroup,
} from "./office-segment-fields";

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
      return intl.formatMessage(officeFilesMessages.officeGroupSlide, values);
    case "notes":
      return intl.formatMessage(officeFilesMessages.officeGroupNotes, values);
    case "document":
      return intl.formatMessage(officeFilesMessages.officeGroupDocument);
    case "header":
      return intl.formatMessage(officeFilesMessages.officeGroupHeader, values);
    case "footer":
      return intl.formatMessage(officeFilesMessages.officeGroupFooter, values);
    case "footnotes":
      return intl.formatMessage(officeFilesMessages.officeGroupFootnotes);
    case "endnotes":
      return intl.formatMessage(officeFilesMessages.officeGroupEndnotes);
    case "comments":
      return intl.formatMessage(officeFilesMessages.officeGroupComments);
    case "sheet":
      return group.name ?? intl.formatMessage(officeFilesMessages.officeGroupOther);
    case "page":
      return intl.formatMessage(officeFilesMessages.officeGroupPage, values);
    case "other":
      return group.name ?? intl.formatMessage(officeFilesMessages.officeGroupOther);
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
    return intl.formatMessage(pdfFileViewerMessages.pdfBlock, { number: position.block });
  }
  if ("altText" in position) {
    return intl.formatMessage(
      position.altText === "title"
        ? officeFilesMessages.officeAltTextTitle
        : officeFilesMessages.officeAltText,
    );
  }
  return intl.formatMessage(officeFilesMessages.officeParagraph, { number: position.paragraph });
}

/**
 * One paragraph or cell. A translation keeps the spaces its source starts and ends with, so a space
 * typed at the end is not part of it yet. The field shows the text as typed until focus leaves, or
 * nobody could type the space before the next word.
 */
function SegmentField({
  segment,
  label,
  failed,
  readOnly,
  onChange,
}: {
  segment: ContentEditorSegment;
  label: string;
  failed: boolean;
  readOnly: boolean;
  onChange: (targetText: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  // A change made elsewhere, such as in the string editor, wins over what was typed here.
  const showTyped =
    typed !== null && officeTargetFromFieldText(typed, segment.sourceText) === segment.targetText;
  return (
    <Textarea
      aria-label={label}
      aria-invalid={failed}
      placeholder={officeFieldText(segment.sourceText)}
      value={showTyped ? typed : officeFieldText(segment.targetText)}
      readOnly={readOnly}
      minHeight="line"
      dir="auto"
      lang={contentLang(segment.targetLocale)}
      onChange={(event) => {
        setTyped(event.target.value);
        onChange(officeTargetFromFieldText(event.target.value, segment.sourceText));
      }}
      onBlur={() => setTyped(null)}
    />
  );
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
            <FormattedMessage {...officeFilesMessages.officeSegmentsHeading} />
          </Title>
          {/* In place of the hint: a line of its own would push the fields down after a save. */}
          {failedCount > 0 && !isSaving ? (
            <Box tagName="p" role="alert" textSize="xsmall" textTone="critical">
              <FormattedMessage
                {...officeFilesMessages.officeSaveDraftsFailed}
                values={{ count: failedCount }}
              />
            </Box>
          ) : (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...officeFilesMessages.officeSegmentsHint} />
            </Text>
          )}
        </Box>
        {canEdit ? (
          <Button
            type="button"
            size="xs"
            pending={isSaving}
            disabled={dirtyIds.length === 0}
            onClick={saveDrafts}
          >
            <FormattedMessage
              {...(dirtyIds.length === 0
                ? officeFilesMessages.officeNoDrafts
                : officeFilesMessages.officeSaveDrafts)}
              values={{ count: dirtyIds.length }}
            />
          </Button>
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
                      <Text
                        size="xsmall"
                        preserveWhitespace
                        tone="subtle"
                        dir="auto"
                        lang={contentLang(segment.sourceLocale)}
                      >
                        <MessageText text={sourceText} />
                      </Text>
                      <ContentEditorPresenceField
                        segmentIds={[segment.id]}
                        targetLocale={segment.targetLocale}
                      >
                        <SegmentField
                          segment={segment}
                          label={label}
                          failed={
                            failedSegmentIds.has(segment.id) && dirtySegmentIds.has(segment.id)
                          }
                          readOnly={readOnly}
                          onChange={(text) => onChange(segment.id, text)}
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
              <FormattedMessage {...officeFilesMessages.officeLoadMoreSegments} />
            </Button>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
