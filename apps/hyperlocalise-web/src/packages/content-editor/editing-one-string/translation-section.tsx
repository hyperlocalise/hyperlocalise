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
import { LockedIcon } from "@/components/ui/locked";
import { CopyIcon, EraserIcon } from "@phosphor-icons/react";
import { useMemo, useRef, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Language } from "@/components/ui/language";

import { analyzeCatMessageFormat } from "@/packages/strings/showing-messages/message-format";
import { parsePluralMessage } from "@/packages/strings/showing-messages/plural-forms";
import { textHeadingsMessages } from "@/packages/content-editor/writing-translations/text-headings.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { LockedStringReason } from "@/packages/strings/describing-strings/locked-string-reason";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorSourceReviewNotice } from "@/packages/strings/describing-strings/source-review";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { DictateButton } from "@/packages/content-editor/dictating-translations/dictate-button";
import type { InsertSpokenText } from "@/packages/content-editor/dictating-translations/dictation";
import { dictationPhrases } from "@/packages/content-editor/dictating-translations/spoken-text";
import { ContentEditorIcuStructureSummary } from "@/packages/content-editor/writing-translations/icu-structure";
import type { WordCompletionSource } from "@/packages/content-editor/writing-translations/word-completion-source";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";
import { ContentEditorKeyPluralStackedForms } from "@/packages/content-editor/translating-plurals/key-plural-forms";
import { ContentEditorPluralFormsGate } from "@/packages/content-editor/translating-plurals/plural-forms-gate";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

export const ContentEditorEditorTargetSection = observer(function ContentEditorEditorTargetSection({
  segment,
  canEditTarget,
  canUnlock,
  isLoading = false,
  onTargetChange,
  pluralForms,
  onPluralFormFocus,
  onPluralFormChange,
  onCopySource,
  onClearTarget,
  completion,
  changesButton,
  changes,
}: {
  segment: ContentEditorSegment;
  canEditTarget: boolean;
  /** The person has an Unlock button for this string. */
  canUnlock?: boolean;
  isLoading?: boolean;
  onTargetChange: (value: string) => void;
  /** The forms of an Android `<plurals>` (a key per form), edited as a card per form. */
  pluralForms?: readonly ContentEditorSegment[];
  onPluralFormFocus?: (formId: string) => void;
  onPluralFormChange?: (formId: string, value: string) => void;
  onCopySource: () => void;
  onClearTarget: () => void;
  /** Where the text box finds words to complete. */
  completion?: WordCompletionSource;
  /** Shows or hides what changed since a saved version. */
  changesButton?: ReactNode;
  /** What changed since a saved version. */
  changes?: ReactNode;
}) {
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

  const spokenTextRef = useRef<InsertSpokenText | null>(null);

  return (
    <Rows tagName="section" spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage
            {...textHeadingsMessages.targetHeading}
            values={{ locale: <Language locale={segment.targetLocale} show="code" /> }}
          />
        </Title>
        {segment.isLocked ? (
          <Row spacing="0.5u" alignY="center">
            <LockedIcon kind="locked" size="sm" />
            <Text tagName="p" size="xsmall">
              <LockedStringReason segment={segment} canUnlock={canUnlock} />
            </Text>
          </Row>
        ) : null}
        <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          {changesButton}
          {canEditTarget ? (
            <>
              {isPluralSource || pluralForms ? null : (
                <DictateButton
                  look="labelled"
                  segment={segment}
                  insertRef={spokenTextRef}
                  getPhrases={() =>
                    dictationPhrases(completion?.getIntelligence()?.glossaryTerms ?? [])
                  }
                  disabled={isLoading}
                />
              )}
              <Button
                variant="ghost"
                size="xs"

                onClick={onCopySource}
                disabled={isLoading}
              >
                <CopyIcon aria-hidden />
                <FormattedMessage {...stringTextActionsMessages.copySource} />
                <ContentEditorShortcutHint shortcut="copySource" />
              </Button>
              <Button
                variant="ghost"
                size="xs"

                onClick={onClearTarget}
                disabled={isLoading || segment.targetText.length === 0}
              >
                <EraserIcon aria-hidden />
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
            maxLength={segment.maxLength}
            locale={segment.targetLocale}
            disabled={!canEditTarget}
            onChange={onTargetChange}
            renderRaw={() => (
              <ContentEditorTargetEditor
                locale={segment.targetLocale}
                key={segment.id}
                sourceText={segment.sourceText}
                sourcePath={segment.sourcePath}
                value={segment.targetText}
                maxLength={segment.maxLength}
                messageFormat={segment.messageFormat}
                placeholderPatterns={segment.placeholderPatterns}
                completion={completion}
                spokenTextRef={spokenTextRef}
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
      {isLoading ? null : changes}
    </Rows>
  );
});
