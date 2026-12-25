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
import { Box } from "@/components/ui/layout/box";
import { CopyIcon, EraserIcon } from "@phosphor-icons/react";
import { useMemo } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Title } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Language } from "@/components/ui/language";

import { analyzeCatMessageFormat } from "@/packages/strings/showing-messages/message-format";
import { parsePluralMessage } from "@/packages/strings/showing-messages/plural-forms";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { contentEditorLockedStringMessages } from "@/packages/strings/describing-strings/locked-string.messages";
import { ContentEditorShowChangesButton } from "@/components/content-editor/changes/content-editor-translation-changes-actions";
import { ContentEditorTranslationChangesSection } from "@/components/content-editor/changes/content-editor-translation-changes-section";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorSourceReviewNotice } from "@/packages/strings/describing-strings/source-review";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorIcuStructureSummary } from "@/packages/content-editor/writing-translations/icu-structure";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";
import { ContentEditorKeyPluralStackedForms } from "@/packages/content-editor/translating-plurals/key-plural-forms";
import { ContentEditorPluralFormsGate } from "@/packages/content-editor/translating-plurals/plural-forms-gate";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import { useWordCompletionSource } from "./word-completion/use-word-completion-source";

export const ContentEditorEditorTargetSection = observer(function ContentEditorEditorTargetSection({
  segment,
  canEditTarget,
  isLoading = false,
  onTargetChange,
  pluralForms,
  onPluralFormFocus,
  onPluralFormChange,
  onCopySource,
  onClearTarget,
}: {
  segment: ContentEditorSegment;
  canEditTarget: boolean;
  isLoading?: boolean;
  onTargetChange: (value: string) => void;
  /** The forms of an Android `<plurals>` (a key per form), edited as a card per form. */
  pluralForms?: readonly ContentEditorSegment[];
  onPluralFormFocus?: (formId: string) => void;
  onPluralFormChange?: (formId: string, value: string) => void;
  onCopySource: () => void;
  onClearTarget: () => void;
}) {
  const completion = useWordCompletionSource({
    segmentId: segment.id,
    targetLocale: segment.targetLocale,
  });
  const sourceMessageAnalysis = useMemo(
    () =>
      analyzeCatMessageFormat(segment.sourceText, {
        messageFormat: segment.messageFormat,
        placeholderPatterns: segment.placeholderPatterns,
      }),
    [segment.messageFormat, segment.placeholderPatterns, segment.sourceText],
  );

  // A lone plural gets one field per form, so the structure summary would only repeat it.
  const isPluralSource = useMemo(
    () => parsePluralMessage(segment.sourceText, segment.messageFormat) !== null,
    [segment.messageFormat, segment.sourceText],
  );

  return (
    <Rows tagName="section" spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage
            {...contentEditorEditorPanelMessages.targetHeading}
            values={{ locale: <Language locale={segment.targetLocale} show="code" /> }}
          />
        </Title>
        {segment.isLocked ? (
          <Box tagName="p" width="full" textSize="xsmall" textTone="subtle">
            <FormattedMessage {...contentEditorLockedStringMessages.lockedBanner} />
          </Box>
        ) : null}
        <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <ContentEditorShowChangesButton segment={segment} />
          {canEditTarget ? (
            <>
              <Button
                variant="ghost"
                size="xs"

                onClick={onCopySource}
                disabled={isLoading}
              >
                <CopyIcon className="size-3" aria-hidden />
                <FormattedMessage {...stringTextActionsMessages.copySource} />
                <ContentEditorShortcutHint shortcut="copySource" />
              </Button>
              <Button
                variant="ghost"
                size="xs"

                onClick={onClearTarget}
                disabled={isLoading || segment.targetText.length === 0}
              >
                <EraserIcon className="size-3" aria-hidden />
                <FormattedMessage {...stringTextActionsMessages.clearTarget} />
                <ContentEditorShortcutHint shortcut="clearTarget" />
              </Button>
            </>
          ) : null}
        </Row>
      </Row>
      <ContentEditorSourceReviewNotice segment={segment} />
      {isLoading ? (
        <Skeleton width="full" height={36} />
      ) : pluralForms && onPluralFormChange ? (
        <ContentEditorKeyPluralStackedForms
          forms={pluralForms}
          locale={segment.targetLocale}
          focusedFormId={segment.id}
          disabled={!canEditTarget}
          onFocusForm={(formId) => onPluralFormFocus?.(formId)}
          onFormChange={onPluralFormChange}
        />
      ) : (
        <ContentEditorPresenceField segmentIds={[segment.id]} targetLocale={segment.targetLocale}>
          <ContentEditorPluralFormsGate
            key={`${segment.id}:${segment.targetLocale}`}
            layout="stacked"
            sourceText={segment.sourceText}
            messageFormat={segment.messageFormat}
            value={segment.targetText}
            locale={segment.targetLocale}
            disabled={!canEditTarget}
            onChange={onTargetChange}
            renderRaw={() => (
              <ContentEditorTargetEditor
                key={segment.id}
                sourceText={segment.sourceText}
                sourcePath={segment.sourcePath}
                value={segment.targetText}
                maxLength={segment.maxLength}
                messageFormat={segment.messageFormat}
                placeholderPatterns={segment.placeholderPatterns}
                completion={completion}
                onChange={onTargetChange}
                disabled={!canEditTarget}
              />
            )}
          />
        </ContentEditorPresenceField>
      )}
      {isPluralSource || pluralForms ? null : (
        <ContentEditorIcuStructureSummary blocks={sourceMessageAnalysis.icuBlocks} />
      )}
      {isLoading ? null : <ContentEditorTranslationChangesSection segment={segment} />}
    </Rows>
  );
});
