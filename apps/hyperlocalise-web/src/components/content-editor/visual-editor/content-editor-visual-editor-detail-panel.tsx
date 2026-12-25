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
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/packages/strings/describing-strings/source-review";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ContentEditorWorkspaceAiRecommendation } from "@/components/content-editor/editor/content-editor-workspace-ai-suggestions";
import { ContentEditorEditorCommentsSection } from "@/components/content-editor/editor/content-editor-editor-comments-section";
import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { ContentEditorEditorSourceSection } from "@/components/content-editor/editor/content-editor-editor-source-section";
import { ContentEditorEditorTargetSection } from "@/components/content-editor/editor/content-editor-editor-target-section";
import { renderGlossaryLink } from "@/components/content-editor/intelligence/render-glossary-link";
import { ContentEditorGlossaryGuidance } from "@/packages/content-editor/using-glossaries/glossary-guidance";
import { ContentEditorIntelligencePanel } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";
import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/packages/strings/describing-strings/locked-string-badge";
import {
  SegmentStatusBadge,
  shouldShowSegmentStatusBadge,
} from "@/packages/strings/describing-strings/string-status";
import { isContentEditorAssetContentKind } from "@/packages/strings/describing-strings/content-kind";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { translationActionsMessages } from "@/packages/content-editor/writing-translations/translation-actions.messages";
import type {
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import { contentEditorVisualEditorMessages } from "./content-editor-visual-editor.messages";
import type { ContentEditorVisualEditorSegment } from "./content-editor-visual-editor.types";

export function ContentEditorVisualEditorDetailPanel({
  segment,
  segmentPosition,
  totalSegments,
  remainingCount,
  intelligence,
  isTargetDirty = false,
  canEditTranslations = true,
  hasPreviousSegment,
  hasNextSegment,
  onPrevious,
  onNext,
  onTargetChange,
  onCopySource,
  onClearTarget,
  onUseAiSuggestion,
  onUseTmMatch,
  onApprove,
  onSaveDraft,
  onAddComment,
  onResolveComment,
  className,
}: {
  segment: ContentEditorVisualEditorSegment | null;
  segmentPosition: number;
  totalSegments: number;
  remainingCount: number;
  intelligence: ContentEditorSegmentIntelligence | null;
  isTargetDirty?: boolean;
  canEditTranslations?: boolean;
  hasPreviousSegment: boolean;
  hasNextSegment: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onTargetChange: (value: string) => void;
  onCopySource: () => void;
  onClearTarget: () => void;
  onUseAiSuggestion: () => void;
  onUseTmMatch?: (match: ContentEditorTranslationMemoryMatch) => void;
  onApprove: () => void;
  onSaveDraft?: () => void;
  onAddComment?: (input: ContentEditorSegmentCommentInput) => void | Promise<void>;
  onResolveComment?: (commentId: string) => void | Promise<void>;
  className?: string;
}) {
  const intl = useIntl();
  const isMac = useIsMac();

  if (!segment || !intelligence) {
    return (
      <aside
        aria-label={intl.formatMessage(contentEditorVisualEditorMessages.selectedStringHeading)}
        className={cn(
          "flex h-full min-h-0 flex-col border-s border-border bg-background",
          className,
        )}
      >
        <Box
          display="flex"
          flexSize="grow"
          alignY="center"
          alignX="center"
          paddingX="3u"
          textAlign="center"
          textSize="small"
          textTone="subtle"
        >
          <FormattedMessage {...contentEditorVisualEditorMessages.emptySelection} />
        </Box>
      </aside>
    );
  }

  const heading =
    segment.contextLabel?.trim() ||
    intl.formatMessage(contentEditorVisualEditorMessages.selectedStringHeading);
  const canApprove =
    canEditTranslations &&
    !isContentEditorSegmentReadOnly(segment) &&
    segment.targetText.trim().length > 0;

  return (
    <aside
      aria-label={intl.formatMessage(contentEditorVisualEditorMessages.selectedStringHeading)}
      className={cn("flex h-full min-h-0 flex-col border-s border-border bg-background", className)}
    >
      <Box
        display="flex"
        alignY="start"
        alignX="spaceBetween"
        spacing="1.5u"
        border="bottom"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Rows spacing="1u" minWidth="0">
          <Title tagName="h2" lineClamp={1} typographyRole="group-title" tone="content">
            {heading}
          </Title>
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            {shouldShowSegmentStatusBadge(segment.status, segment.isHidden) ? (
              <SegmentStatusBadge status={segment.status} />
            ) : null}
            {segment.isHidden ? <ContentEditorHiddenStringBadge /> : null}
            {segment.isLocked ? <ContentEditorLockedStringBadge /> : null}
            {segment.outsideTask && !segment.isLocked ? <ContentEditorOutsideTaskBadge /> : null}
            {segment.sourceReviewPending ? <ContentEditorSourceReviewBadge /> : null}
            {isTargetDirty ? (
              <Badge variant="unsaved">
                <FormattedMessage {...contentEditorEditorPanelMessages.unsavedChanges} />
              </Badge>
            ) : null}
            <Text tagName="span" font="mono" size="xxsmall" tone="subtle" numeric="tabular">
              <FormattedMessage
                {...contentEditorVisualEditorMessages.stringPosition}
                values={{ position: segmentPosition, total: totalSegments }}
              />
            </Text>
            {remainingCount > 0 ? (
              <Text tagName="span" size="xxsmall" tone="subtle">
                <FormattedMessage
                  {...contentEditorVisualEditorMessages.remainingCount}
                  values={{ count: remainingCount }}
                />
              </Text>
            ) : null}
          </Row>
        </Rows>
        <Box display="flex" flexSize="fixed" alignY="center" spacing="0.25u">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onPrevious}
            disabled={!hasPreviousSegment}
            aria-label={intl.formatMessage(contentEditorEditorPanelMessages.previousSegmentAria)}
          >
            <ArrowLeftIcon className="size-4 rtl:rotate-180" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onNext}
            disabled={!hasNextSegment}
            aria-label={intl.formatMessage(contentEditorEditorPanelMessages.nextSegmentAria)}
          >
            <ArrowRightIcon className="size-4 rtl:rotate-180" />
          </Button>
        </Box>
      </Box>

      <ScrollArea height="fill">
        <Box paddingX="2u" paddingY="2u" display="flex" flexDirection="column" spacing="3u">
          <ContentEditorEditorSourceSection
            sourceText={segment.sourceText}
            targetText={segment.targetText}
            sourceLocale={segment.sourceLocale}
            segmentKey={segment.key}
            sourcePath={segment.sourcePath}
            placeholderPatterns={segment.placeholderPatterns}
          />

          <ContentEditorEditorTargetSection
            segment={segment}
            canEditTarget={canEditTranslations && !isContentEditorSegmentReadOnly(segment)}
            onTargetChange={onTargetChange}
            onCopySource={onCopySource}
            onClearTarget={onClearTarget}
          />

          <ContentEditorWorkspaceAiRecommendation
            intelligence={intelligence}
            isLoading={false}
            onUseAiSuggestion={onUseAiSuggestion}
          />
        </Box>

        <Box border="top">
          <ContentEditorIntelligencePanel
            intelligence={intelligence}
            contentKind={segment.contentKind}
            targetText={segment.targetText}
            showAgentContext={false}
            showVisualContext={false}
            canEditTranslations={canEditTranslations}
            isTranslationLocked={isContentEditorSegmentReadOnly(segment)}
            canLookupFreshContext={false}
            onUseTmMatch={onUseTmMatch}
            onInsertCharacter={
              isContentEditorAssetContentKind(segment.contentKind)
                ? undefined
                : (character) => onTargetChange(`${segment.targetText}${character}`)
            }
          />
          <ContentEditorGlossaryGuidance
            renderGlossaryLink={renderGlossaryLink}
            intelligence={intelligence}
            segmentId={segment.id}
            sourceText={segment.sourceText}
            targetText={segment.targetText}
            sourceLocale={segment.sourceLocale}
            targetLocale={segment.targetLocale}
            canEditTranslations={canEditTranslations}
            isTranslationLocked={isContentEditorSegmentReadOnly(segment)}
          />
        </Box>

        <Box border="top" paddingX="2u" paddingY="2u">
          <ContentEditorEditorCommentsSection
            segment={segment}
            isLoading={false}
            canAddComment={Boolean(onAddComment)}
            supportsIssueComments={false}
            isPostingComment={false}
            isResolvingComment={false}
            resolvingCommentId={null}
            onAddComment={onAddComment}
            onResolveComment={onResolveComment}
          />
        </Box>
      </ScrollArea>

      <Box
        display="flex"
        flexWrap="wrap"
        alignY="center"
        spacing="1u"
        border="top"
        background="canvas"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Button variant="default" width="grow-on-mobile" onClick={onApprove} disabled={!canApprove}>
          <FormattedMessage {...translationActionsMessages.approve} />
          <ContentEditorEditorShortcutKbd shortcut="approve" isMac={isMac} tone="onPrimary" />
        </Button>
        {onSaveDraft ? (
          <Button
            variant="outline"
            width="grow-on-mobile"
            onClick={onSaveDraft}
            disabled={!canApprove}
          >
            <FormattedMessage {...translationActionsMessages.saveAsDraft} />
          </Button>
        ) : null}
      </Box>
    </aside>
  );
}
