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
import { useSplitAndJoinShortcuts } from "@/packages/content-editor/changing-strings/use-split-and-join-shortcuts";
import { useContentEditorSegmentEditSelection } from "@/components/content-editor/segment/use-segment-edit-selection";
import { ContentEditorStringFailure } from "@/packages/content-editor/showing-failures/failure-notices";
import { ContentEditorStringResult } from "@/packages/content-editor/showing-results/result-notices";
import { withoutSaveFailureChecks } from "@/packages/strings/describing-strings/string-types";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorGroupVariantsGate } from "@/components/content-editor/groups/content-editor-workspace-group-variants";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import { useHasGroupTranslationVariants } from "../groups/use-content-editor-group-variants";

import { observer } from "mobx-react-lite";
import { useTranslationsToCompare } from "@/components/content-editor/segment/use-translations-to-compare";
import { useIntl } from "react-intl";

import { ContentEditorWorkspaceSegmentActionsMenu } from "@/components/content-editor/segment/content-editor-workspace-segment-actions-menu";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { useIsMac } from "@/hooks/use-is-mac";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";

import { translationActionsMessages } from "@/packages/content-editor/writing-translations/translation-actions.messages";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { Box } from "@/components/ui/layout/box";

import { ContentEditorEditorActions } from "@/packages/content-editor/editing-one-string/translation-buttons";
import { ContentEditorWorkspaceAiRecommendation } from "@/components/content-editor/editor/content-editor-workspace-ai-suggestions";
import { ContentEditorEditorCommentsSection } from "@/packages/content-editor/commenting-on-strings/comments-section";
import { ContentEditorEditorFormatChecksSection } from "@/packages/content-editor/showing-checks/format-checks-section";
import { ContentEditorEditorHeader } from "@/packages/content-editor/editing-one-string/string-header";
import { ContentEditorEditorMqmErrorSection } from "@/packages/content-editor/showing-checks/mark-error-section";
import { useContentEditorEditorHotkeys } from "@/packages/content-editor/editing-one-string/use-editing-shortcuts";
import { PageActionsArea } from "@/components/ui/page-actions";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { StringArrows } from "@/packages/content-editor/editing-one-string/string-arrows";
import { ContentEditorEditorShortcutHintBar } from "@/packages/content-editor/using-shortcuts/shortcut-hint-bar";
import {
  ContentEditorEditorImageSourceSection,
  ContentEditorEditorImageTargetSection,
} from "@/packages/content-editor/translating-media/image-sections";
import {
  ContentEditorEditorVideoSourceSection,
  ContentEditorEditorVideoTargetSection,
} from "@/packages/content-editor/translating-media/video-sections";
import type { ContentEditorEditorPanelProps } from "./content-editor-editor-panel.types";
import { ContentEditorEditorSourceSection } from "@/packages/content-editor/editing-one-string/source-section";
import { ContentEditorWorkspaceTranslationSection } from "@/components/content-editor/editor/content-editor-workspace-translation-section";

function isImageEditorSegment(segment: ContentEditorEditorPanelProps["segment"]) {
  return segment.contentKind === "image_file" || segment.contentKind === "image_url";
}

function isVideoEditorSegment(segment: ContentEditorEditorPanelProps["segment"]) {
  return segment.contentKind === "video_file" || segment.contentKind === "video_url";
}

function isAssetEditorSegment(segment: ContentEditorEditorPanelProps["segment"]) {
  return isImageEditorSegment(segment) || isVideoEditorSegment(segment);
}

export const ContentEditorEditorPanel = observer(function ContentEditorEditorPanel({
  segment,
  segmentPosition,
  totalSegments,
  formatChecks,
  explainingGuidelineCheckId = null,
  onExplainGuideline,
  intelligence,
  isEditorBusy = false,
  isApproving = false,
  isSavingDraft = false,
  isLookingUpContext = false,
  isAiSuggestionLoading = false,
  isFormatChecksLoading = false,
  isCommentsLoading = false,
  isSegmentTargetLoading = false,
  isImageBusy = false,
  isImageGenerating = false,
  canApprove = true,
  needsReviewer = false,
  canAddComment = false,
  canEditTranslations = true,
  canLookupContext = false,
  canUseAiRecommendation = false,
  isTargetDirty = false,
  isPostingComment = false,
  isResolvingComment = false,
  resolvingCommentId = null,
  commentPostError,
  providerKind = null,
  onTargetChange,
  pluralForms,
  onPluralFormFocus,
  onPluralFormChange,
  onCopySource,
  onClearTarget,
  onUseAiSuggestion,
  onApprove,
  onSaveDraft,
  onAddComment,
  onAddToIssueSheet,
  onResolveComment,
  primaryActionLabel,
  onAskQuestion,
  onGenerateAiRecommendation,
  aiRecommendationError,
  aiRecommendationCreditExhausted = false,
  onPrevious,
  onNext,
  onPreviousUntranslated,
  onNextUntranslated,
  hasPreviousSegment,
  hasNextSegment,
  segmentShareUrl = null,
  onTreatAsImage,
  onTreatAsVideo,
  onRegenerateImage,
  onUploadImage,
  onToggleLocked,
  onMarkMqmError,
  showKeyboardHints = false,
}: ContentEditorEditorPanelProps) {
  const intl = useIntl();
  const translationsToCompare = useTranslationsToCompare(segment);
  const isMac = useIsMac();
  const isPhone = useIsPhone();
  const ui = useOptionalCatWorkspace()?.ui;
  const upgradeHref = useAiFeaturesUpgradeHref();
  const resolvedPrimaryActionLabel =
    primaryActionLabel ?? intl.formatMessage(translationActionsMessages.approve);
  const supportsIssueComments = providerKind === "crowdin" && canAddComment;
  // Divergent grouped rows are edited per translation; the single-target actions would
  // overwrite every copy with this row's translation.
  const hasTranslationVariants = useHasGroupTranslationVariants(segment, segment.targetLocale);

  // The selected segment is a cached view that reads the live draft through getters, so it keeps
  // its identity while the person types. Read the values first: the React Compiler then caches on
  // them, where a computation over `segment` itself is cached on its identity and goes stale.
  const targetText = segment.targetText;
  const targetAssetUrl = isAssetEditorSegment(segment) ? segment.targetAssetUrl : undefined;
  const isSegmentLocked = isContentEditorSegmentReadOnly(segment);
  const actionState = (() => {
    const isActionBlocked = isApproving || isSavingDraft || isSegmentTargetLoading || isImageBusy;
    const hasTargetText = Boolean(targetAssetUrl) || targetText.trim().length > 0;

    return {
      canTriggerApprove:
        canApprove &&
        hasTargetText &&
        !isActionBlocked &&
        !isSegmentLocked &&
        !hasTranslationVariants,
      // Saving a draft needs edit rights, not approval: a translator saves drafts too.
      canTriggerSaveDraft:
        canEditTranslations &&
        hasTargetText &&
        !isActionBlocked &&
        !isSegmentLocked &&
        !hasTranslationVariants,
      canTriggerFindContext:
        canLookupContext && !isApproving && !isSavingDraft && !isLookingUpContext && !isImageBusy,
      canEditTarget: canEditTranslations && !isEditorBusy && !isImageBusy && !isSegmentLocked,
    };
  })();

  const sectionResetKeys = [segment.id];
  const isAssetSegment = isAssetEditorSegment(segment);
  const resolvedOnSaveDraft = isAssetSegment || hasTranslationVariants ? undefined : onSaveDraft;
  // Variant rows and assets have their own target controls; one-target edits would clobber them.
  const canEditSingleTarget =
    actionState.canEditTarget && !isAssetSegment && !hasTranslationVariants;

  useSplitAndJoinShortcuts(segment, useContentEditorSegmentEditSelection());
  useContentEditorEditorHotkeys({
    hasPreviousSegment,
    hasNextSegment,
    canTriggerApprove: actionState.canTriggerApprove,
    canTriggerSaveDraft: actionState.canTriggerSaveDraft,
    canTriggerFindContext: actionState.canTriggerFindContext,
    canEditTarget: canEditSingleTarget && !isSegmentTargetLoading,
    onPrevious,
    onNext,
    onPreviousUntranslated,
    onNextUntranslated,
    onApprove,
    onSaveDraft: resolvedOnSaveDraft,
    onCopySource,
    onClearTarget,
    onAskQuestion,
    onSearchSelection: ui ? (text) => ui.requestTmSearch(text) : undefined,
  });

  return (
    <Box display="flex" height="full" minHeight="0" flexDirection="column" background="canvas">
      <PageActionsArea>
        <ContentEditorSectionErrorBoundary section="editor.header" resetKeys={sectionResetKeys}>
          <ContentEditorEditorHeader
            segment={segment}
            segmentPosition={segmentPosition}
            totalSegments={totalSegments}
            isTargetDirty={isTargetDirty}
            actionsMenu={
              <ContentEditorWorkspaceSegmentActionsMenu
                segment={segment}
                segmentShareUrl={segmentShareUrl}
                onAddToIssueSheet={onAddToIssueSheet}
                isAddToIssueSheetDisabled={isApproving || isSavingDraft}
                activity={{
                  segmentId: segment.id,
                  sourcePath: segment.sourcePath,
                  targetLocale: segment.targetLocale,
                  label: segment.key,
                }}
              />
            }
            hasPreviousSegment={hasPreviousSegment}
            hasNextSegment={hasNextSegment}
            isMac={isMac}
            onPrevious={onPrevious}
            onNext={onNext}
            isNavigationBlocked={isApproving || isSavingDraft}
            canEditTranslations={canEditTranslations}
            onToggleLocked={onToggleLocked}
          />
        </ContentEditorSectionErrorBoundary>

        <Box minHeight="0" flexSize="grow" overflow="scrollY" scrollbarGutter="both">
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-5 sm:px-6 lg:space-y-7 lg:px-8 lg:py-8">
            <ContentEditorSectionErrorBoundary section="editor.source" resetKeys={sectionResetKeys}>
              {isVideoEditorSegment(segment) || segment.looksLikeVideoUrl ? (
                <ContentEditorEditorVideoSourceSection
                  segment={segment}
                  canEdit={actionState.canEditTarget}
                  isBusy={isImageBusy}
                  onTreatAsVideo={
                    onTreatAsVideo ? (treatAsVideo) => onTreatAsVideo(treatAsVideo) : undefined
                  }
                  onRegenerate={needsReviewer ? undefined : onRegenerateImage}
                />
              ) : isImageEditorSegment(segment) || segment.looksLikeImageUrl ? (
                <ContentEditorEditorImageSourceSection
                  segment={segment}
                  canEdit={actionState.canEditTarget}
                  isBusy={isImageBusy}
                  onTreatAsImage={
                    onTreatAsImage ? (treatAsImage) => onTreatAsImage(treatAsImage) : undefined
                  }
                  onRegenerate={needsReviewer ? undefined : onRegenerateImage}
                />
              ) : (
                <ContentEditorEditorSourceSection
                  sourceText={segment.sourceText}
                  targetText={segment.targetText}
                  translations={translationsToCompare}
                  sourceLocale={segment.sourceLocale}
                  segmentKey={segment.key}
                  sourcePath={segment.sourcePath}
                  placeholderPatterns={segment.placeholderPatterns}
                />
              )}
            </ContentEditorSectionErrorBoundary>

            <ContentEditorSectionErrorBoundary section="editor.target" resetKeys={sectionResetKeys}>
              {isVideoEditorSegment(segment) ? (
                <ContentEditorPresenceField
                  segmentIds={[segment.id]}
                  targetLocale={segment.targetLocale}
                  isOpen
                >
                  <ContentEditorEditorVideoTargetSection
                    segment={segment}
                    canEdit={actionState.canEditTarget}
                    needsReviewer={needsReviewer}
                    isBusy={isImageBusy}
                    isLoading={isSegmentTargetLoading}
                    onUpload={onUploadImage}
                    onRegenerate={onRegenerateImage}
                  />
                </ContentEditorPresenceField>
              ) : isImageEditorSegment(segment) ? (
                <ContentEditorPresenceField
                  segmentIds={[segment.id]}
                  targetLocale={segment.targetLocale}
                  isOpen
                >
                  <ContentEditorEditorImageTargetSection
                    segment={segment}
                    canEdit={actionState.canEditTarget}
                    needsReviewer={needsReviewer}
                    isBusy={isImageBusy}
                    isGenerating={isImageGenerating}
                    isLoading={isSegmentTargetLoading}
                    onUpload={onUploadImage}
                    onRegenerate={onRegenerateImage}
                  />
                </ContentEditorPresenceField>
              ) : (
                <ContentEditorGroupVariantsGate
                  segment={segment}
                  locale={segment.targetLocale}
                  ai={
                    canUseAiRecommendation || Boolean(upgradeHref)
                      ? {
                          intelligence,
                          isLoading: isAiSuggestionLoading,
                          error: aiRecommendationError,
                          aiCreditExhausted: aiRecommendationCreditExhausted,
                          onGenerateAiRecommendation,
                        }
                      : undefined
                  }
                >
                  <ContentEditorWorkspaceTranslationSection
                    segment={segment}
                    canEditTarget={actionState.canEditTarget}
                    canUnlock={canEditTranslations && Boolean(onToggleLocked)}
                    isLoading={isSegmentTargetLoading}
                    onTargetChange={onTargetChange}
                    pluralForms={pluralForms}
                    onPluralFormFocus={onPluralFormFocus}
                    onPluralFormChange={onPluralFormChange}
                    onCopySource={onCopySource}
                    onClearTarget={onClearTarget}
                  />
                </ContentEditorGroupVariantsGate>
              )}
              <ContentEditorStringFailure
                segmentId={segment.id}
                targetLocale={segment.targetLocale}
                formatChecks={formatChecks}
              />
              <Box position="relative">
                <ContentEditorStringResult segmentId={segment.id} />
              </Box>
            </ContentEditorSectionErrorBoundary>

            <ContentEditorSectionErrorBoundary
              section="editor.actions"
              resetKeys={sectionResetKeys}
            >
              <ContentEditorEditorActions
                primaryActionLabel={resolvedPrimaryActionLabel}
                isMac={isMac}
                canTriggerApprove={actionState.canTriggerApprove}
                canTriggerSaveDraft={actionState.canTriggerSaveDraft}
                isApproving={isApproving}
                isSavingDraft={isSavingDraft}
                onApprove={onApprove}
                onSaveDraft={resolvedOnSaveDraft}
                showApprove={!hasTranslationVariants}
                arrows={
                  <StringArrows
                    hasPrevious={hasPreviousSegment}
                    hasNext={hasNextSegment}
                    isMac={isMac}
                    disabled={isApproving || isSavingDraft}
                    onPrevious={onPrevious}
                    onNext={onNext}
                  />
                }
              />
            </ContentEditorSectionErrorBoundary>

            {(canUseAiRecommendation || Boolean(upgradeHref)) &&
            !isAssetEditorSegment(segment) &&
            !hasTranslationVariants ? (
              <ContentEditorSectionErrorBoundary
                section="editor.aiRecommendation"
                resetKeys={sectionResetKeys}
              >
                <ContentEditorWorkspaceAiRecommendation
                  intelligence={intelligence}
                  isLoading={isAiSuggestionLoading}
                  error={aiRecommendationError}
                  aiCreditExhausted={aiRecommendationCreditExhausted}
                  onUseAiSuggestion={onUseAiSuggestion}
                  onGenerateAiRecommendation={onGenerateAiRecommendation}
                  pluralTarget={{
                    sourceText: segment.sourceText,
                    messageFormat: segment.messageFormat,
                    locale: segment.targetLocale,
                  }}
                />
              </ContentEditorSectionErrorBoundary>
            ) : null}

            {!isAssetEditorSegment(segment) ? (
              <ContentEditorSectionErrorBoundary
                section="editor.formatChecks"
                resetKeys={sectionResetKeys}
              >
                <ContentEditorEditorFormatChecksSection
                  formatChecks={withoutSaveFailureChecks(formatChecks)}
                  scope={`${segment.id}:${segment.targetLocale}`}
                  isLoading={isFormatChecksLoading}
                  explainingCheckId={explainingGuidelineCheckId}
                  onExplain={onExplainGuideline}
                />
              </ContentEditorSectionErrorBoundary>
            ) : null}

            {onMarkMqmError &&
            !isAssetSegment &&
            !hasTranslationVariants &&
            !isTargetDirty &&
            segment.targetText.trim() ? (
              <ContentEditorSectionErrorBoundary
                section="editor.mqmError"
                resetKeys={sectionResetKeys}
              >
                <ContentEditorEditorMqmErrorSection
                  key={segment.id}
                  targetText={segment.targetText}
                  onSubmit={onMarkMqmError}
                />
              </ContentEditorSectionErrorBoundary>
            ) : null}

            <ContentEditorSectionErrorBoundary
              section="editor.comments"
              resetKeys={sectionResetKeys}
            >
              <ContentEditorEditorCommentsSection
                segment={segment}
                isLoading={isCommentsLoading}
                canAddComment={canAddComment}
                supportsIssueComments={supportsIssueComments}
                isPostingComment={isPostingComment}
                isResolvingComment={isResolvingComment}
                resolvingCommentId={resolvingCommentId}
                commentPostError={commentPostError}
                onAddComment={onAddComment}
                onOpenIssueSheet={onAddToIssueSheet}
                onResolveComment={onResolveComment}
              />
            </ContentEditorSectionErrorBoundary>
          </div>
        </Box>
      </PageActionsArea>
      {showKeyboardHints && !isPhone ? <ContentEditorEditorShortcutHintBar isMac={isMac} /> : null}
    </Box>
  );
});

export type { ContentEditorEditorPanelProps } from "./content-editor-editor-panel.types";
